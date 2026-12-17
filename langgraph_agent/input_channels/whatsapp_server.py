import os
import hmac
import hashlib
import logging
import asyncio
import re
import time
from collections import deque, defaultdict
from contextlib import asynccontextmanager
from dotenv import load_dotenv

load_dotenv()

import sys
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import requests
from fastapi import FastAPI, Request, HTTPException, BackgroundTasks
from fastapi.responses import PlainTextResponse, JSONResponse

from app.pipeline import handle_request
from app.checkpointer import close_checkpointer
from app.core_workflows.maintenance.mcp_client import mcp_client as maintenance_mcp
from app.core_workflows.rent_reminder.daily import rent_scheduler

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


def _validate_whatsapp_token_sync() -> None:
    """Calls Meta's Graph API at startup to check if the access token is valid.
    Logs a clear, actionable warning if the token has expired (they rotate
    every 24h during testing) so the developer knows immediately instead of
    only finding out when a reply fails to send later."""
    if not (WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID):
        logger.warning(
            "⚠️  WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID not set -- "
            "WhatsApp reply delivery will be skipped. Set them in .env."
        )
        return
    url = f"https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}"
    try:
        resp = requests.get(url, headers={"Authorization": f"Bearer {WHATSAPP_ACCESS_TOKEN}"}, timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            display = data.get("display_phone_number", "N/A")
            logger.info(f"✅ WhatsApp access token is VALID (phone: {display})")
        else:
            error_msg = resp.json().get("error", {}).get("message", resp.text[:200])
            logger.warning(
                f"❌ WhatsApp access token is EXPIRED or INVALID — {error_msg}\n"
                f"   → Go to https://developers.facebook.com/apps/ → your app → WhatsApp → API Setup\n"
                f"   → Click 'Generate' under Temporary Access Token, paste it into .env, and restart."
            )
    except Exception as e:
        logger.warning(f"⚠️  Could not validate WhatsApp token (network issue?): {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Maintenance calls its MCP server (ticket creation); connect it once at
    # process startup, not per request. The FAQ searches listings on Neon
    # since P6-6, so the property-search MCP server is not started (P6-13).
    logger.info("Connecting maintenance MCP client...")

    try:
        await maintenance_mcp.connect()
        logger.info("Maintenance MCP client connected.")
    except Exception:
        logger.exception("Failed to connect maintenance MCP client -- full traceback above.")

    # Validate WhatsApp access token early so expired tokens are caught
    # at startup rather than on the first failed reply send.
    _validate_whatsapp_token_sync()

    try:
        if rent_scheduler.start():
            logger.info("Daily rent scan scheduler running.")
    except Exception as e:
        logger.error(f"Failed to start rent scheduler: {e}")

    yield

    logger.info("Shutting down -- stopping rent scheduler, disconnecting the MCP client and checkpointer...")
    await rent_scheduler.stop()
    await maintenance_mcp.disconnect()
    await close_checkpointer()


app = FastAPI(title="ELARION WhatsApp Agent API (Meta Cloud API)", lifespan=lifespan)

# --- Meta WhatsApp Cloud API config ------------------------------------
# All of these come from Meta for Developers > your App > WhatsApp > API Setup.
# For testing, Meta gives you a free test phone number, a temporary access
# token (24h, regenerate as needed while testing), and lets you add up to 5
# recipient test numbers -- no business verification or payment required
# until you're ready to move past testing.
WHATSAPP_ACCESS_TOKEN = os.getenv("WHATSAPP_ACCESS_TOKEN")
WHATSAPP_PHONE_NUMBER_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
WHATSAPP_APP_SECRET = os.getenv("WHATSAPP_APP_SECRET")
# You choose this string yourself and enter the same value in the Meta App
# Dashboard's webhook config -- it's just a shared secret for the one-time
# verification handshake, not the same as the App Secret used for signing.
WHATSAPP_VERIFY_TOKEN = os.getenv("WHATSAPP_VERIFY_TOKEN")
WHATSAPP_API_VERSION = os.getenv("WHATSAPP_API_VERSION", "v25.0")

# VALIDATE_META_SIGNATURE defaults to "true" -- production-safe by default.
# Only ever set "false" for a throwaway local debugging session.
VALIDATE_META_SIGNATURE = os.getenv("VALIDATE_META_SIGNATURE", "true").lower() == "true"

GRAPH_API_URL = f"https://graph.facebook.com/{WHATSAPP_API_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages"

# --- 4.4 Per-phone-number rate limiting -------------------------------
# Simple in-memory sliding-window limiter: caps how many inbound messages a
# single phone number can push into the AI pipeline per minute. This is a
# process-local dict (fine for a single-instance deployment; if this is ever
# horizontally scaled behind a load balancer, move this to Redis so all
# instances share one counter). Protects against a looping/broken tenant
# device or a bad actor who has the webhook URL and a valid signature.
RATE_LIMIT_MAX_MESSAGES = int(os.getenv("WHATSAPP_RATE_LIMIT_MAX_MESSAGES", "10"))
RATE_LIMIT_WINDOW_SECONDS = int(os.getenv("WHATSAPP_RATE_LIMIT_WINDOW_SECONDS", "60"))
_message_timestamps: dict[str, deque] = defaultdict(deque)


# WhatsApp message types that carry a file (P4-8).
MEDIA_TYPES = {"image", "document", "audio", "video"}


# Meta re-sends a webhook it thinks failed (server down, slow 200), sometimes hours
# later. Each message id is handled once; replays within this window are dropped.
SEEN_MESSAGE_TTL_SECONDS = 24 * 3600
_SEEN_MESSAGE_MAX = 10000
_seen_messages: "dict[str, float]" = {}


def _already_handled(message_id: str | None) -> bool:
    """True if this Meta message id was handled recently; otherwise remembers it."""
    if not message_id:
        return False
    now = time.time()
    if len(_seen_messages) > _SEEN_MESSAGE_MAX:
        for mid in [m for m, t in _seen_messages.items() if now - t > SEEN_MESSAGE_TTL_SECONDS]:
            _seen_messages.pop(mid, None)
        while len(_seen_messages) > _SEEN_MESSAGE_MAX:
            _seen_messages.pop(next(iter(_seen_messages)))
    seen_at = _seen_messages.get(message_id)
    if seen_at is not None and now - seen_at <= SEEN_MESSAGE_TTL_SECONDS:
        return True
    _seen_messages[message_id] = now
    return False


# P11-22: the same text sent twice by the tenant (new message id each time, e.g. they
# thought the first got lost) is answered once: dropped while the first is still being
# handled or was answered in the last IDENTICAL_TEXT_WINDOW_SECONDS. If the first
# failed (no reply went out), the repeat is handled.
IDENTICAL_TEXT_WINDOW_SECONDS = 120
_recent_texts: "dict[tuple[str, str], dict]" = {}
REPLY_TARGET_SECONDS = 5.0


def _text_key(from_number: str, text: str) -> tuple[str, str]:
    return (from_number or "", re.sub(r"[^\w]+", " ", (text or "").lower()).strip())


def _repeat_of_recent(from_number: str, text: str) -> bool:
    """True if this is a repeat of a message being handled or just answered; else remembers it."""
    now = time.time()
    for k in [k for k, v in _recent_texts.items() if now - v["at"] > IDENTICAL_TEXT_WINDOW_SECONDS]:
        _recent_texts.pop(k, None)
    key = _text_key(from_number, text)
    seen = _recent_texts.get(key)
    if seen and seen["state"] in ("in_flight", "answered"):
        return True
    _recent_texts[key] = {"at": now, "state": "in_flight"}
    return False


def _mark_text(from_number: str, text: str, state: str) -> None:
    key = _text_key(from_number, text)
    if state == "failed":
        _recent_texts.pop(key, None)
    elif key in _recent_texts:
        _recent_texts[key]["state"] = state


def _is_rate_limited(phone_number: str) -> bool:
    """True if this phone number has already hit the per-window message cap."""
    now = time.monotonic()
    window_start = now - RATE_LIMIT_WINDOW_SECONDS
    timestamps = _message_timestamps[phone_number]

    while timestamps and timestamps[0] < window_start:
        timestamps.popleft()

    if len(timestamps) >= RATE_LIMIT_MAX_MESSAGES:
        return True

    timestamps.append(now)
    return False


# --- 4.3 Alerting when a WhatsApp reply fails to send -------------------
# Before this, a failed send to Meta's Graph API was only logged -- the
# tenant was left with no reply and nobody on the team knew. This posts to a
# Slack incoming webhook (or logs a CRITICAL line as a fallback if no
# webhook is configured) so a human actually finds out.
TEAM_ALERT_WEBHOOK_URL = os.getenv("TEAM_ALERT_WEBHOOK_URL")


def _alert_team(message: str) -> None:
    if not TEAM_ALERT_WEBHOOK_URL:
        logger.critical(f"[TEAM ALERT -- no TEAM_ALERT_WEBHOOK_URL configured] {message}")
        return
    try:
        requests.post(TEAM_ALERT_WEBHOOK_URL, json={"text": message}, timeout=5)
    except Exception as e:
        # Alerting must never itself crash message processing.
        logger.error(f"Failed to post team alert to TEAM_ALERT_WEBHOOK_URL: {e}")


def _verify_meta_signature(raw_body: bytes, signature_header: str) -> None:
    """Rejects any POST that didn't actually come from Meta.

    Meta signs the raw request body with your App Secret (HMAC-SHA256) and
    sends it as "X-Hub-Signature-256: sha256=<hex>". This must be checked
    against the *raw* bytes, before any JSON parsing -- key ordering in a
    re-serialized JSON body would break the comparison. Skipping this check
    means anyone who finds your webhook URL can post fake messages straight
    into your orchestrator/maintenance/faq graphs as if they were real
    tenant input.
    """
    if not VALIDATE_META_SIGNATURE:
        logger.warning("Meta signature validation is DISABLED -- do not run this in production.")
        return

    if not WHATSAPP_APP_SECRET:
        raise RuntimeError("WHATSAPP_APP_SECRET is not set -- cannot validate webhook signatures.")

    if not signature_header or not signature_header.startswith("sha256="):
        raise HTTPException(status_code=403, detail="Missing or malformed X-Hub-Signature-256 header")

    expected_signature = signature_header.removeprefix("sha256=")
    computed_signature = hmac.new(
        WHATSAPP_APP_SECRET.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_signature, computed_signature):
        logger.error("Meta signature validation failed for inbound webhook request")
        raise HTTPException(status_code=403, detail="Invalid signature")


@app.get("/health")
async def health_check():
    return {"status": "healthy"}


@app.get("/whatsapp/webhook")
async def verify_webhook(request: Request):
    """
    Meta calls this once (GET, not POST) when you register/save the webhook
    URL in the App Dashboard, to prove you control the endpoint. It sends
    hub.mode, hub.verify_token, and hub.challenge as query params -- if the
    token matches WHATSAPP_VERIFY_TOKEN, echo hub.challenge back as plain
    text. This has nothing to do with actual message traffic; it only runs
    once per webhook URL you configure.
    """
    params = request.query_params
    mode = params.get("hub.mode")
    token = params.get("hub.verify_token")
    challenge = params.get("hub.challenge")

    if mode == "subscribe" and token == WHATSAPP_VERIFY_TOKEN:
        logger.info("Webhook verification succeeded")
        return PlainTextResponse(content=challenge or "", status_code=200)

    logger.warning("Webhook verification failed -- token mismatch or missing params")
    raise HTTPException(status_code=403, detail="Verification failed")


@app.post("/whatsapp/webhook")
async def whatsapp_webhook(request: Request, background_tasks: BackgroundTasks):
    """
    Meta calls this on every inbound event -- messages, but also delivery/
    read status updates, which arrive on the same endpoint and must be
    ignored rather than treated as tenant input. Shape (trimmed):

      {
        "entry": [{
          "changes": [{
            "value": {
              "messages": [{"from": "923...", "id": "wamid...", "text": {"body": "..."}}],
              "statuses": [...]   -- present instead of "messages" for delivery receipts
            }
          }]
        }]
      }

    We ack Meta immediately (200, empty body) and process the pipeline call
    + reply-send in the background -- Meta expects a fast response or it
    will retry, which would otherwise duplicate-process the same message.
    """
    raw_body = await request.body()
    signature_header = request.headers.get("X-Hub-Signature-256", "")
    _verify_meta_signature(raw_body, signature_header)

    payload = await request.json()

    for entry in payload.get("entry", []):
        for change in entry.get("changes", []):
            value = change.get("value", {})
            messages = value.get("messages", [])

            for message in messages:
                mtype = message.get("type")
                attachment_type = None
                if mtype in MEDIA_TYPES:
                    # P4-8: files can't be received yet. Pass a placeholder so the
                    # tenant gets an honest reply (never "we received it").
                    attachment_type = mtype
                    caption = (message.get(mtype) or {}).get("caption") or ""
                    body_text = f"[{mtype} attachment] {caption}".strip()
                elif mtype != "text":
                    logger.info(f"Ignoring non-text message type: {mtype}")
                    continue
                else:
                    body_text = message.get("text", {}).get("body", "").strip()

                from_number = message.get("from", "")
                message_id = message.get("id")

                contacts = value.get("contacts", [])
                profile_name = contacts[0].get("profile", {}).get("name") if contacts else None

                if not from_number or not body_text:
                    logger.warning(f"Ignoring malformed message payload: {message}")
                    continue

                if _already_handled(message_id):
                    logger.info(f"Duplicate WhatsApp message {message_id} from {from_number} ignored (already handled)")
                    continue

                if _is_rate_limited(from_number):
                    logger.warning(
                        f"Rate limit exceeded for {from_number} "
                        f"({RATE_LIMIT_MAX_MESSAGES} msgs / {RATE_LIMIT_WINDOW_SECONDS}s) -- dropping message."
                    )
                    continue

                logger.info(f"Inbound WhatsApp message from {from_number} (id={message_id}): {body_text!r}")

                if _repeat_of_recent(from_number, body_text):
                    logger.info(f"Repeated text from {from_number} ignored (same message within "
                                f"{IDENTICAL_TEXT_WINDOW_SECONDS}s is being handled / was answered): {body_text!r}")
                    continue

                background_tasks.add_task(
                    _process_and_reply,
                    from_number=from_number,
                    body_text=body_text,
                    message_id=message_id,
                    profile_name=profile_name,
                    attachment_type=attachment_type,
                )
            # "statuses" entries (sent/delivered/read/failed receipts) are not
            # tenant input: one log line each, so delivery problems are visible.
            for status in value.get("statuses", []):
                _log_meta_status(status)

    return JSONResponse(content={"status": "received"}, status_code=200)


def _log_meta_status(status: dict) -> None:
    """One line per Meta delivery status: message id, status, error code(s)."""
    try:
        errors = status.get("errors") or []
        codes = ",".join(str(e.get("code")) for e in errors) or "-"
        detail = "; ".join(str(e.get("title") or e.get("message") or "") for e in errors)
        line = (f"[META STATUS] id={status.get('id')} status={status.get('status')} "
                f"to={status.get('recipient_id')} error_code={codes}")
        if detail:
            line += f" error={detail[:200]}"
        (logger.warning if errors else logger.info)(line)
    except Exception as e:  # logging must never break the webhook
        logger.warning(f"[META STATUS] could not log status entry: {e}")


async def _process_and_reply(from_number: str, body_text: str, message_id: str, profile_name: str,
                             attachment_type: str | None = None):
    started = time.monotonic()
    failed = False
    try:
        metadata = {"message_id": message_id, "profile_name": profile_name}
        if attachment_type:
            metadata["attachment_type"] = attachment_type
        final_response = await handle_request(
            channel="whatsapp",
            user_id=from_number,
            raw_text=body_text,
            channel_metadata=metadata,
        )
    except Exception as e:
        logger.error(f"Error processing WhatsApp message from {from_number}: {e}")
        final_response = "Sorry, I ran into an error processing that. Please try again shortly."
        failed = True
    thought = time.monotonic() - started

    # Echoed to the console for local testing. Must never block the send: a
    # console that can't encode a character (e.g. Windows cp1252 and the
    # U+202F an LLM put in a time) used to raise here, and the tenant got no reply.
    _console_echo(f"[WhatsApp -> {from_number}] {final_response}")

    # P11-22: the Graph API call is blocking; run it off the event loop so one slow
    # send never delays the other tenants' replies.
    sent = await asyncio.to_thread(_send_whatsapp_message, to=from_number, body=final_response)
    total = time.monotonic() - started
    _mark_text(from_number, body_text, "failed" if (failed or sent is False) else "answered")
    (logger.warning if total > REPLY_TARGET_SECONDS else logger.info)(
        f"[LATENCY] reply to {from_number} in {total:.1f}s (pipeline {thought:.1f}s, send {total - thought:.1f}s)")


def _console_echo(line: str) -> None:
    try:
        print(line, flush=True)
    except UnicodeEncodeError:
        encoding = getattr(sys.stdout, "encoding", None) or "ascii"
        try:
            print(line.encode(encoding, "replace").decode(encoding), flush=True)
        except Exception:
            pass
    except Exception:
        pass


def _send_whatsapp_message(to: str, body: str) -> None:
    from app.utils.send_allowlist import send_allowed
    if not send_allowed(to):
        return
    if not (WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID):
        logger.warning(
            f"WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID not set -- "
            f"skipping actual send to {to}. Reply was still generated "
            f"correctly (see the [WhatsApp -> ...] line above); this only "
            f"affects delivering it back over the Graph API."
        )
        return

    headers = {
        "Authorization": f"Bearer {WHATSAPP_ACCESS_TOKEN}",
        "Content-Type": "application/json",
    }
    payload = {
        "messaging_product": "whatsapp",
        "to": to,
        "type": "text",
        "text": {"body": body},
    }

    try:
        response = requests.post(GRAPH_API_URL, headers=headers, json=payload, timeout=10)
        if response.status_code >= 400:
            logger.error(f"Failed to send WhatsApp reply to {to}: {response.status_code} {response.text}")
            _alert_team(
                f"WhatsApp reply FAILED to send to {to} "
                f"(HTTP {response.status_code}): {response.text[:300]}"
            )
        else:
            logger.info(f"Sent WhatsApp reply to {to}")
            return True
        return False
    except Exception as e:
        logger.error(f"Failed to send WhatsApp reply to {to}: {e}")
        _alert_team(f"WhatsApp reply FAILED to send to {to} (exception): {e}")
        return False


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8003)
