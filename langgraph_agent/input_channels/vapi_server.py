"""
VAPI voice channel: VAPI's "Custom LLM" calls this server for every caller turn.

Endpoints
  POST /vapi/chat/completions   OpenAI-compatible chat completions (VAPI may append
                                /chat/completions to the configured base URL, so
                                /vapi/chat/completions/chat/completions is accepted too)
  POST /vapi/webhook            VAPI server messages: end-of-call-report (after-call
                                WhatsApp summary), transfer-destination-request
  GET  /vapi/timings            recent per-turn response times (authenticated)
  GET  /health

Authentication (C6): every /vapi request must carry the shared secret
VAPI_WEBHOOK_SECRET, either as "Authorization: Bearer <secret>" (VAPI's Custom LLM
credential / server credential) or as an "X-Vapi-Secret: <secret>" header. Anything
else gets 401. With no secret configured every request is refused (503), unless
VAPI_AUTH_DISABLED=true for local experiments.

Voice: replies are rewritten for speech (app/voice/speech.py) and streamed as
OpenAI SSE chunks, one sentence per chunk, so speech starts with the first
sentence. If the pipeline takes longer than VAPI_FILLER_AFTER_SECONDS a short
filler ("One moment.") is spoken first. Each turn's timing is logged as
[VAPI TIMING].

Repeated requests (P7-7): VAPI may send a turn again (it re-sends when the caller
says "Hello?" because nothing was heard yet, and fires early on a partial
transcript). A request with the same message count whose user text equals the
previous one, or only adds a few filler words, reuses that turn's answer instead
of running the pipeline again. Turns of one call never run at the same time.

Emergency transfer: when a turn raised an EMERGENCY escalation and ON_CALL_PHONE is
set, the reply says the caller is being transferred and a transferCall tool call
to ON_CALL_PHONE follows (the assistant must define a transferCall tool with that
destination). Without ON_CALL_PHONE the reply is unchanged (team calls back).
"""
import asyncio
import hmac
import json
import logging
import os
import re
import sys
import time
import uuid
from collections import OrderedDict, deque
from contextlib import asynccontextmanager
from typing import Any, Deque, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

load_dotenv()
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.pipeline import handle_request_detailed  # noqa: E402
from app.checkpointer import close_checkpointer  # noqa: E402
from app.utils.phone import normalize_phone  # noqa: E402
from app.voice.speech import sentences, to_speech  # noqa: E402

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)



def warm_llm_clients() -> None:
    """P7-5: build the cached LLM clients now, so the first caller's turn does not
    block the event loop for ~1.5 s while SSL contexts load. Never raises."""
    try:
        from app.orchestrator.nodes import get_llm as orchestrator_llm
        from app.core_workflows.faq.nodes.common import get_llm as faq_llm
        from app.core_workflows.maintenance.nodes.common import get_llm as maintenance_llm
        for make in (orchestrator_llm, faq_llm, maintenance_llm):
            make()
        logger.info("LLM clients warmed.")
    except Exception:
        logger.warning("Could not warm LLM clients", exc_info=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Maintenance creates tickets through its MCP server: connect once at startup
    # (as the WhatsApp server does), otherwise a leak report fails with
    # "MCP Client not connected".
    from app.core_workflows.maintenance.mcp_client import mcp_client as maintenance_mcp
    try:
        await maintenance_mcp.connect()
        logger.info("Maintenance MCP client connected.")
    except Exception:
        logger.exception("Failed to connect maintenance MCP client -- full traceback above.")
    if not _secret() and not _auth_disabled():
        logger.error("VAPI_WEBHOOK_SECRET is not set: every /vapi request will be refused.")
    warm_llm_clients()
    yield
    await maintenance_mcp.disconnect()
    await close_checkpointer()


app = FastAPI(title="ELARION VAPI Agent API", lifespan=lifespan)

FALLBACK_REPLY = "I'm sorry, I couldn't complete that just now. A member of our team will call you back."
NO_TEXT_REPLY = "Sorry, I didn't catch that. Could you say it again?"
FILLERS = ("One moment, let me check that for you.", "Okay, just a second while I look that up.",
           "Let me check that for you, one moment.")
TRANSFER_LINE = "I'm transferring you to our on-call team now. Please stay on the line."
CALLBACK_LINE = "A member of the team will call you back right away."
TIMINGS: Deque[Dict[str, Any]] = deque(maxlen=200)


# ── authentication (C6) ──────────────────────────────────────────────────────

def _secret() -> str:
    return (os.getenv("VAPI_WEBHOOK_SECRET") or "").strip()


def _auth_disabled() -> bool:
    return os.getenv("VAPI_AUTH_DISABLED", "").strip().lower() in ("1", "true", "yes")


async def require_vapi(request: Request) -> None:
    """Only VAPI (which knows the shared secret) may call /vapi endpoints."""
    if _auth_disabled():
        return
    secret = _secret()
    if not secret:
        logger.error("[vapi] VAPI_WEBHOOK_SECRET is not set: refusing request")
        raise HTTPException(status_code=503, detail="VAPI authentication is not configured")
    supplied = (request.headers.get("x-vapi-secret") or "").strip()
    auth = (request.headers.get("authorization") or "").strip()
    if not supplied and auth.lower().startswith("bearer "):
        supplied = auth[7:].strip()
    if not supplied or not hmac.compare_digest(supplied.encode(), secret.encode()):
        logger.warning("[vapi] rejected request to %s: missing or wrong secret", request.url.path)
        raise HTTPException(status_code=401, detail="unauthorized")


# ── request helpers ──────────────────────────────────────────────────────────

def caller_number(body: Dict[str, Any]) -> Optional[str]:
    """The caller's phone number in E.164, from call.customer.number (or a
    top-level customer.number), or None for withheld / web calls."""
    for holder in ((body.get("call") or {}).get("customer"), body.get("customer")):
        if isinstance(holder, dict) and holder.get("number"):
            number = normalize_phone(holder["number"])
            if number:
                return number
    return None


def _text(content: Any) -> str:
    """OpenAI message content: a string, or a list of {type: text, text} parts."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(str(p.get("text") or "") for p in content if isinstance(p, dict)).strip()
    return ""


def last_user_text(messages: List[Dict[str, Any]]) -> str:
    """This turn's caller words: the last user message (earlier turns live in the checkpointer)."""
    for msg in reversed(messages or []):
        if msg.get("role") == "user":
            return _text(msg.get("content")).strip()
    return ""


def on_call_number() -> Optional[str]:
    """ON_CALL_PHONE in E.164, if set and (on dev) allowed by OUTBOUND_ALLOWLIST."""
    number = normalize_phone((os.getenv("ON_CALL_PHONE") or "").strip())
    if not number:
        return None
    from app.utils.send_allowlist import send_allowed
    if not send_allowed(number):
        logger.warning("[vapi] ON_CALL_PHONE is not in OUTBOUND_ALLOWLIST: no transfer")
        return None
    return number


def spoken_reply(text: str, transfer_to: Optional[str]) -> str:
    speech = to_speech(text or "") or FALLBACK_REPLY
    if transfer_to:
        speech = speech.replace(CALLBACK_LINE, TRANSFER_LINE) if CALLBACK_LINE in speech \
            else f"{speech} {TRANSFER_LINE}"
    return speech


# ── OpenAI-format output ─────────────────────────────────────────────────────

def _chunk(cid: str, created: int, model: str, delta: Dict[str, Any], finish: Optional[str] = None) -> str:
    body = {"id": cid, "object": "chat.completion.chunk", "created": created, "model": model,
            "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
    return f"data: {json.dumps(body)}\n\n"


def transfer_tool_call(number: str) -> Dict[str, Any]:
    return {"index": 0, "id": f"call_{uuid.uuid4().hex[:16]}", "type": "function",
            "function": {"name": "transferCall", "arguments": json.dumps({"destination": number})}}


# ── chat completions ─────────────────────────────────────────────────────────

async def _run_turn(user_id: str, user_text: str, call_id: str):
    return await handle_request_detailed(
        channel="vapi", user_id=user_id, raw_text=user_text,
        channel_metadata={"session_id": call_id, "call_id": call_id}, thread_key=call_id)


# ── P7-7: repeated requests and one turn at a time per call ─────────────────

_CALLS: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()
_MAX_CALLS = 500
# Words a caller adds when nothing was heard yet ("..., hello? are you there?").
_FILLER_EXTRA_RE = re.compile(
    r"^(?:[\s,.!?-]*(?:hello|hi|hey|uh|um|are you there|can you hear me|anyone there)[\s,.!?-]*){0,3}$",
    re.IGNORECASE)


def _norm(text: str) -> str:
    return " ".join((text or "").lower().split())


def is_repeat(prev_text: Optional[str], new_text: str) -> bool:
    """True when new_text is the previous turn again, plus at most a few filler words."""
    prev, new = _norm(prev_text or ""), _norm(new_text)
    if not prev or not new.startswith(prev):
        return False
    return bool(_FILLER_EXTRA_RE.match(new[len(prev):]))


def _call_state(call_id: str) -> Dict[str, Any]:
    state = _CALLS.get(call_id)
    if state is None:
        state = {"lock": asyncio.Lock(), "n": None, "text": None, "task": None}
        _CALLS[call_id] = state
        while len(_CALLS) > _MAX_CALLS:
            _CALLS.popitem(last=False)
    return state


def start_turn(call_id: str, user_id: str, user_text: str, n_messages: int):
    """The task answering this request: the previous turn's task when VAPI repeats
    it, otherwise a new pipeline run that waits for the call's previous turn."""
    state = _call_state(call_id)
    prev = state["task"]
    if prev is not None and state["n"] == n_messages and is_repeat(state["text"], user_text):
        logger.info("[vapi] repeated request for call %s: reusing the previous turn's answer", call_id)
        return prev

    async def serialized():
        async with state["lock"]:
            return await _run_turn(user_id, user_text, call_id)

    task = asyncio.create_task(serialized())
    state.update(n=n_messages, text=user_text, task=task)
    return task


def _record_timing(entry: Dict[str, Any]) -> None:
    TIMINGS.append(entry)
    logger.info("[VAPI TIMING] call=%s first_text_ms=%s pipeline_ms=%s total_ms=%s filler=%s "
                "transfer=%s chars=%s", entry["call_id"], entry["first_text_ms"], entry["pipeline_ms"],
                entry["total_ms"], entry["filler"], entry["transfer"], entry["chars"])


@app.post("/vapi/chat/completions", dependencies=[Depends(require_vapi)])
@app.post("/vapi/chat/completions/chat/completions", dependencies=[Depends(require_vapi)], include_in_schema=False)
async def vapi_chat_completions(request: Request):
    """OpenAI-compatible endpoint for VAPI's Custom LLM; routes through the master pipeline."""
    t0 = time.perf_counter()
    body = await request.json()
    messages = body.get("messages", [])
    stream = bool(body.get("stream", False))
    model = str(body.get("model") or "elarion")
    call_id = (body.get("call") or {}).get("id") or "vapi-dev-session"
    caller = caller_number(body)       # identifies the tenant (H5); call id = thread key
    user_id = caller or call_id
    user_text = last_user_text(messages)
    logger.info("[vapi] turn: stream=%s messages=%d call_id=%s caller_identified=%s",
                stream, len(messages), call_id, bool(caller))

    task = start_turn(call_id, user_id, user_text, len(messages)) if user_text else None
    cid, created = f"chatcmpl-{uuid.uuid4().hex[:12]}", int(time.time())

    async def outcome():
        """(speech, transfer_to, pipeline_ms) once the pipeline is done. Never raises."""
        if task is None:
            return NO_TEXT_REPLY, None, 0
        try:
            turn = await task
            transfer_to = on_call_number() if turn.emergency else None
            return spoken_reply(turn.final_response, transfer_to), transfer_to, \
                int((time.perf_counter() - t0) * 1000)
        except Exception as e:
            logger.error("[vapi] pipeline failed for call %s: %s", call_id, e, exc_info=True)
            return FALLBACK_REPLY, None, int((time.perf_counter() - t0) * 1000)

    filler_after = float(os.getenv("VAPI_FILLER_AFTER_SECONDS", "1.5"))

    if not stream:
        speech, transfer_to, pipeline_ms = await outcome()
        message: Dict[str, Any] = {"role": "assistant", "content": speech}
        if transfer_to:
            message["tool_calls"] = [{k: v for k, v in transfer_tool_call(transfer_to).items() if k != "index"}]
        total = int((time.perf_counter() - t0) * 1000)
        _record_timing({"call_id": call_id, "first_text_ms": total, "pipeline_ms": pipeline_ms, "total_ms": total,
                        "filler": False, "transfer": bool(transfer_to), "chars": len(speech), "stream": False})
        return {"id": cid, "object": "chat.completion", "created": created, "model": model,
                "choices": [{"index": 0, "message": message,
                             "finish_reason": "tool_calls" if transfer_to else "stop"}]}

    async def generate_sse():
        first_ms: Optional[int] = None
        filler_used = False
        yield _chunk(cid, created, model, {"role": "assistant", "content": ""})
        if task is not None:
            done, _ = await asyncio.wait({task}, timeout=filler_after)
            if not done:
                filler_used = True
                first_ms = int((time.perf_counter() - t0) * 1000)
                yield _chunk(cid, created, model, {"content": FILLERS[len(TIMINGS) % len(FILLERS)] + " "})
        speech, transfer_to, pipeline_ms = await outcome()
        for sentence in sentences(speech) or [speech]:
            if first_ms is None:
                first_ms = int((time.perf_counter() - t0) * 1000)
            yield _chunk(cid, created, model, {"content": sentence + " "})
        if transfer_to:
            yield _chunk(cid, created, model, {"tool_calls": [transfer_tool_call(transfer_to)]})
        yield _chunk(cid, created, model, {}, "tool_calls" if transfer_to else "stop")
        yield "data: [DONE]\n\n"
        _record_timing({"call_id": call_id, "first_text_ms": first_ms, "pipeline_ms": pipeline_ms,
                        "total_ms": int((time.perf_counter() - t0) * 1000), "filler": filler_used,
                        "transfer": bool(transfer_to), "chars": len(speech), "stream": True})

    return StreamingResponse(generate_sse(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ── VAPI server messages ─────────────────────────────────────────────────────

async def _summarize(report: Dict[str, Any]) -> None:
    from app.voice.call_summary import send_call_summary
    result = await send_call_summary(report)
    logger.info("[VAPI SUMMARY] call=%s status=%s mode=%s to=%s message_id=%s reason=%s error=%s",
                result.get("call_id"), result.get("status"), result.get("mode"), result.get("to"),
                result.get("message_id"), result.get("reason"), result.get("error"))


@app.post("/vapi/webhook", dependencies=[Depends(require_vapi)])
async def vapi_webhook(request: Request, background: BackgroundTasks):
    body = await request.json()
    message = body.get("message") or {}
    kind = message.get("type")
    call = message.get("call") or {}
    logger.info("[vapi] server message: type=%s call_id=%s ended_reason=%s", kind, call.get("id"),
                message.get("endedReason"))
    if kind == "end-of-call-report":
        _CALLS.pop(call.get("id"), None)
        background.add_task(_summarize, message)
        return JSONResponse({"status": "received"})
    if kind == "transfer-destination-request":
        number = on_call_number()
        if number:
            return {"destination": {"type": "number", "number": number}}
        return {"error": "No on-call number is configured."}
    return JSONResponse({"status": "ignored"})


@app.get("/vapi/timings", dependencies=[Depends(require_vapi)])
async def vapi_timings():
    return {"turns": list(TIMINGS)}


@app.get("/health")
async def health_check():
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn
    # Windows: psycopg async needs the selector loop (same as app/server.py).
    loop = asyncio.SelectorEventLoop if sys.platform == "win32" else "auto"
    uvicorn.run(app, host="0.0.0.0", port=8002, loop=loop)
