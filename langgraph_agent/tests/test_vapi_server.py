"""P7-1 / C6 / P7-2 / P7-3: VAPI Custom LLM endpoint: shared-secret auth, OpenAI SSE
streaming (one sentence per chunk, filler when slow), timings, emergency transfer
to ON_CALL_PHONE, and the server-message webhook."""
import asyncio
import json

import pytest
from fastapi.testclient import TestClient

import input_channels.vapi_server as vapi
from tests.test_vapi_caller import SECRET, turn

AUTH = {"Authorization": f"Bearer {SECRET}"}
BODY = {"messages": [{"role": "system", "content": "sys"}, {"role": "user", "content": "hello"}],
        "call": {"id": "call-1", "customer": {"number": "+923710151072"}}}


@pytest.fixture
def pipeline(monkeypatch):
    """Configurable fake pipeline: set .reply / .emergency / .delay."""
    class P:
        reply = "Hello there. How can I help?"
        emergency = False
        delay = 0.0
        calls = []
    p = P()

    async def fake(**kw):
        p.calls.append(kw)
        if p.delay:
            await asyncio.sleep(p.delay)
        return turn(p.reply, p.emergency)

    monkeypatch.setenv("VAPI_WEBHOOK_SECRET", SECRET)
    monkeypatch.delenv("VAPI_AUTH_DISABLED", raising=False)
    monkeypatch.delenv("ON_CALL_PHONE", raising=False)
    monkeypatch.delenv("OUTBOUND_ALLOWLIST", raising=False)
    monkeypatch.setattr(vapi, "handle_request_detailed", fake)
    vapi._CALLS.clear()
    return p


def post(body=BODY, headers=AUTH, path="/vapi/chat/completions"):
    c = TestClient(vapi.app)  # no lifespan: no MCP subprocess
    return c.post(path, json=body, headers=headers)


def sse(r):
    events = [line[6:] for line in r.text.splitlines() if line.startswith("data: ")]
    assert events[-1] == "[DONE]"
    return [json.loads(e) for e in events[:-1]]


def content(chunks):
    return [c["choices"][0]["delta"].get("content") for c in chunks if c["choices"][0]["delta"].get("content")]


# ── C6: authentication ───────────────────────────────────────────────────────

def test_no_secret_header_is_rejected(pipeline):
    r = post(headers={})
    assert r.status_code == 401 and not pipeline.calls


def test_wrong_secret_is_rejected(pipeline):
    assert post(headers={"Authorization": "Bearer nope"}).status_code == 401
    assert post(headers={"X-Vapi-Secret": "nope"}).status_code == 401
    assert not pipeline.calls


def test_bearer_and_x_vapi_secret_are_accepted(pipeline):
    assert post(headers=AUTH).status_code == 200
    assert post(headers={"X-Vapi-Secret": SECRET}).status_code == 200


def test_unconfigured_secret_refuses_everything(pipeline, monkeypatch):
    monkeypatch.delenv("VAPI_WEBHOOK_SECRET")
    assert post().status_code == 503 and not pipeline.calls


def test_webhook_and_timings_need_the_secret(pipeline):
    c = TestClient(vapi.app)  # no lifespan: no MCP subprocess
    assert c.post("/vapi/webhook", json={"message": {"type": "status-update"}}).status_code == 401
    assert c.get("/vapi/timings").status_code == 401
    assert c.get("/health").status_code == 200   # health stays open


def test_appended_chat_completions_path_is_accepted(pipeline):
    assert post(path="/vapi/chat/completions/chat/completions").status_code == 200


# ── streaming and voice ──────────────────────────────────────────────────────

def test_stream_is_openai_sse_one_sentence_per_chunk(pipeline):
    pipeline.reply = "**Hello** there. Your rent of PKR 42,000 is due on 2027-01-01."
    r = post({**BODY, "stream": True})
    assert r.headers["content-type"].startswith("text/event-stream")
    chunks = sse(r)
    assert all(c["object"] == "chat.completion.chunk" and c["id"] == chunks[0]["id"] for c in chunks)
    assert chunks[0]["choices"][0]["delta"]["role"] == "assistant"
    assert content(chunks) == ["Hello there. ", "Your rent of 42,000 rupees is due on 1 January 2027. "]
    assert chunks[-1]["choices"][0]["finish_reason"] == "stop"


def test_slow_pipeline_speaks_a_filler_first(pipeline, monkeypatch):
    monkeypatch.setenv("VAPI_FILLER_AFTER_SECONDS", "0.05")
    pipeline.delay = 0.3
    texts = content(sse(post({**BODY, "stream": True})))
    assert texts[0].strip() in vapi.FILLERS
    assert texts[1] == "Hello there. "


def test_fast_pipeline_has_no_filler(pipeline, monkeypatch):
    monkeypatch.setenv("VAPI_FILLER_AFTER_SECONDS", "5")
    texts = content(sse(post({**BODY, "stream": True})))
    assert texts[0] == "Hello there. "


def test_timing_is_recorded_per_turn(pipeline):
    vapi.TIMINGS.clear()
    post({**BODY, "stream": True})
    c = TestClient(vapi.app)  # no lifespan: no MCP subprocess
    turns = c.get("/vapi/timings", headers=AUTH).json()["turns"]
    t = turns[-1]
    assert t["call_id"] == "call-1" and t["stream"] is True
    assert t["first_text_ms"] is not None and t["first_text_ms"] <= t["total_ms"]


def test_non_stream_reply_is_spoken_text(pipeline):
    pipeline.reply = "- one\n- two\n- three\n- four\n- five"
    msg = post().json()["choices"][0]["message"]
    assert msg["content"] == "One. Two. Three. And 2 more."
    assert "tool_calls" not in msg


def test_empty_user_text_asks_again(pipeline):
    r = post({"messages": [{"role": "system", "content": "sys"}], "call": {"id": "c"}})
    assert r.json()["choices"][0]["message"]["content"] == vapi.NO_TEXT_REPLY and not pipeline.calls


def test_pipeline_error_gives_a_safe_spoken_reply(pipeline, monkeypatch):
    async def boom(**kw):
        raise RuntimeError("down")
    monkeypatch.setattr(vapi, "handle_request_detailed", boom)
    assert post().json()["choices"][0]["message"]["content"] == vapi.FALLBACK_REPLY


# ── P7-3: emergency transfer ─────────────────────────────────────────────────

EMERGENCY_TEXT = ("This sounds like an emergency. I've logged it as an emergency ticket, #TKT-0aa03f0f, and I'm "
                  "alerting our property team now. A member of the team will call you back right away. "
                  "If anyone is in danger, leave the area now and call emergency services on 911.")


def test_emergency_transfers_to_on_call_phone(pipeline, monkeypatch):
    monkeypatch.setenv("ON_CALL_PHONE", "+92 324 5096264")
    pipeline.reply, pipeline.emergency = EMERGENCY_TEXT, True
    chunks = sse(post({**BODY, "stream": True}))
    spoken = "".join(content(chunks))
    assert vapi.TRANSFER_LINE in spoken and vapi.CALLBACK_LINE not in spoken
    calls = [c["choices"][0]["delta"]["tool_calls"] for c in chunks if "tool_calls" in c["choices"][0]["delta"]]
    fn = calls[0][0]["function"]
    assert fn["name"] == "transferCall" and json.loads(fn["arguments"]) == {"destination": "+923245096264"}
    assert chunks[-1]["choices"][0]["finish_reason"] == "tool_calls"


def test_emergency_without_on_call_phone_keeps_the_reply(pipeline):
    pipeline.reply, pipeline.emergency = EMERGENCY_TEXT, True
    chunks = sse(post({**BODY, "stream": True}))
    assert vapi.CALLBACK_LINE in "".join(content(chunks))
    assert not any("tool_calls" in c["choices"][0]["delta"] for c in chunks)


def test_on_call_phone_outside_allowlist_is_not_dialled(pipeline, monkeypatch):
    monkeypatch.setenv("ON_CALL_PHONE", "+15125550000")
    monkeypatch.setenv("OUTBOUND_ALLOWLIST", "+923710151072,+923245096264")
    pipeline.reply, pipeline.emergency = EMERGENCY_TEXT, True
    msg = post().json()["choices"][0]["message"]
    assert "tool_calls" not in msg


def test_non_stream_emergency_has_tool_call(pipeline, monkeypatch):
    monkeypatch.setenv("ON_CALL_PHONE", "+923245096264")
    pipeline.reply, pipeline.emergency = EMERGENCY_TEXT, True
    choice = post().json()["choices"][0]
    assert choice["finish_reason"] == "tool_calls"
    assert choice["message"]["tool_calls"][0]["function"]["name"] == "transferCall"


def test_no_transfer_for_a_non_emergency(pipeline, monkeypatch):
    monkeypatch.setenv("ON_CALL_PHONE", "+923245096264")
    assert "tool_calls" not in post().json()["choices"][0]["message"]


# ── webhook ──────────────────────────────────────────────────────────────────

def test_transfer_destination_request(pipeline, monkeypatch):
    c = TestClient(vapi.app)  # no lifespan: no MCP subprocess
    r = c.post("/vapi/webhook", json={"message": {"type": "transfer-destination-request"}}, headers=AUTH)
    assert "error" in r.json()
    monkeypatch.setenv("ON_CALL_PHONE", "+923245096264")
    r = c.post("/vapi/webhook", json={"message": {"type": "transfer-destination-request"}}, headers=AUTH)
    assert r.json() == {"destination": {"type": "number", "number": "+923245096264"}}


def test_end_of_call_report_triggers_the_summary(pipeline, monkeypatch):
    seen = []

    async def fake_summary(report):
        seen.append(report)
        return {"status": "SENT", "call_id": report["call"]["id"]}
    import app.voice.call_summary as cs
    monkeypatch.setattr(cs, "send_call_summary", fake_summary)
    report = {"type": "end-of-call-report", "call": {"id": "call-9"}, "customer": {"number": "+923710151072"}}
    c = TestClient(vapi.app)  # no lifespan: no MCP subprocess
    r = c.post("/vapi/webhook", json={"message": report}, headers=AUTH)
    assert r.status_code == 200 and seen and seen[0]["call"]["id"] == "call-9"


# ── P7-7: repeated VAPI requests, one turn at a time per call ────────────────

def _body(user_text, call_id="call-r", extra=()):
    msgs = [{"role": "system", "content": "sys"}, {"role": "assistant", "content": "Hello"},
            *extra, {"role": "user", "content": user_text}]
    return {"stream": True, "messages": msgs, "call": {"id": call_id}}


@pytest.mark.parametrize("prev,new,expected", [
    ("There is a leak.", "There is a leak.", True),
    ("There is a leak.", "there is a leak.  Hello?", True),
    ("There is a leak.", "There is a leak. Hello? Are you there?", True),
    ("Hi. Uh,", "Hi. Uh, there is a water leak in my kitchen.", False),
    ("There is a leak.", "There is a leak. Also the toilet is blocked.", False),
    ("Yes.", "No.", False),
    (None, "Hello", False),
])
def test_is_repeat(prev, new, expected):
    assert vapi.is_repeat(prev, new) is expected


def test_repeated_request_reuses_the_answer(pipeline):
    """Both requests in one event loop, as in the server (TestClient uses a loop per request)."""
    import httpx
    pipeline.reply = "May our technician enter your unit?"

    async def both():
        transport = httpx.ASGITransport(app=vapi.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://t") as c:
            a = await c.post("/vapi/chat/completions", json=_body("Water is leaking under my sink."), headers=AUTH)
            b = await c.post("/vapi/chat/completions", json=_body("Water is leaking under my sink. Hello?"),
                             headers=AUTH)
            return a, b
    r1, r2 = asyncio.run(both())
    first, again = content(sse(r1)), content(sse(r2))
    assert len(pipeline.calls) == 1
    assert first == again == ["May our technician enter your unit? "]


def test_longer_text_or_a_new_turn_runs_the_pipeline(pipeline):
    post(_body("Hi. Uh,"))
    post(_body("Hi. Uh, there is a water leak in my kitchen."))
    post(_body("Yes.", extra=({"role": "user", "content": "x"}, {"role": "assistant", "content": "Enter?"})))
    assert [c["raw_text"] for c in pipeline.calls] == [
        "Hi. Uh,", "Hi. Uh, there is a water leak in my kitchen.", "Yes."]


def test_same_text_on_a_later_turn_is_not_a_repeat(pipeline):
    post(_body("Yes."))
    post(_body("Yes.", extra=({"role": "user", "content": "x"}, {"role": "assistant", "content": "Pets?"})))
    assert len(pipeline.calls) == 2


def test_turns_of_one_call_never_overlap(monkeypatch, pipeline):
    running, overlaps = {"n": 0}, []

    async def slow(**kw):
        running["n"] += 1
        overlaps.append(running["n"])
        await asyncio.sleep(0.05)
        running["n"] -= 1
        return turn("ok", False)
    monkeypatch.setattr(vapi, "handle_request_detailed", slow)

    async def main():
        t1 = vapi.start_turn("call-o", "u", "first", 3)
        t2 = vapi.start_turn("call-o", "u", "second thing entirely", 3)
        t3 = vapi.start_turn("call-other", "u", "other call", 3)
        await asyncio.gather(t1, t2, t3)
    asyncio.run(main())
    assert max(overlaps) == 2          # the other call may run alongside ...
    vapi._CALLS.clear()

    async def same_call_only():
        await asyncio.gather(vapi.start_turn("call-o", "u", "a", 3), vapi.start_turn("call-o", "u", "b c d e", 5))
    overlaps.clear()
    asyncio.run(same_call_only())
    assert max(overlaps) == 1          # ... but one call's turns run one after another


def test_end_of_call_forgets_the_call(pipeline, monkeypatch):
    monkeypatch.setattr(vapi, "_summarize", lambda report: asyncio.sleep(0))
    post(_body("Water is leaking."))
    assert "call-r" in vapi._CALLS
    post({"message": {"type": "end-of-call-report", "call": {"id": "call-r"}}}, path="/vapi/webhook")
    assert "call-r" not in vapi._CALLS
