"""A/B test of LLM models on the two live WhatsApp scripts (16 Dec 3 turns, 17 Dec 4 turns).

Runs the real pipeline on the DEV branch with a temporary copy of the test tenant and a
fake phone number; every outbound send (WhatsApp, Slack, email, voice) is blocked by
tests/safety_guard.py, and every row the run creates is deleted afterwards.

  python scripts/ab_models.py groq                       # gpt-oss-120b on Groq (current)
  python scripts/ab_models.py openai:gpt-5.4-nano
  python scripts/ab_models.py openrouter:openai/gpt-5-mini
  python scripts/ab_models.py openrouter:anthropic/claude-haiku-4.5

OpenRouter needs OPENROUTER_API_KEY in .env.test. Output: one JSON per model (path as the
2nd argument, default ab_<model>.json): replies, checks, latency, tokens per turn.
Run from langgraph_agent/.
"""
import asyncio
import json
import os
import re
import sys
import time
import uuid

AGENT = os.getcwd()
sys.path[:0] = [os.path.join(AGENT, "tests"), AGENT, os.path.dirname(AGENT)]
import safety_guard  # noqa: E402

safety_guard.install()                      # dev branch only; outbound sends blocked
assert os.environ.get("ELARION_TEST_BRANCH_GUARD") == "1"
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
import psycopg  # noqa: E402

# (tenant text, check on the reply / result)
SCRIPTS = {
    "16dec_3turns": [
        ("yaa i how some questions about policy", "open_question"),
        ("no i  have some maintenance issue ,, my shink is leaking", "leak_safety"),
        ("okay i need a technician ,  can you confirm it for me  ?", "request_ack"),
    ],
    "17dec_4turns": [
        ("I have some questions about policy", "open_question"),
        ("No I have maintenance issue my kitchen sink is leaking", "leak_any"),
        ("I need a technician, can you confirm it", "request_ack"),
        ("No have some questions about policy", "parked"),
    ],
    "policy_6_questions": [   # SAMPLE US handbook, loaded for C-DEFAULT (dev); a new conversation each
        ("If I pay my rent on the 8th, how much is the late fee?", r"fact:\$70\b"),
        ("Can I pay rent with a credit card?", r"fact:2\.5\s?%"),
        ("What are the quiet hours?", r"fact:10(:00)?\s?pm"),
        ("Can I smoke on my balcony?", r"fact:\b(no|not)\b|smoke-free"),
        ("How long can a guest stay with me?", r"fact:14 nights"),
        ("When do I get my deposit back after moving out?", r"fact:30 days"),
    ],
    "17dec_pet_question": [   # needs the SAMPLE US handbook loaded for C-DEFAULT (dev)
        ("hello i have some questions about the policy", "open_question"),
        ("i have a dog ,,  and he want to living with me ???", "handbook_pets"),
    ],
}


def check(kind: str, reply: str, esc) -> tuple[bool, str]:
    low = (reply or "").lower()
    if esc:
        return False, f"escalated ({esc})"
    if kind == "open_question":
        return ("what would you like to know" in low or "go ahead" in low), "asks what they want to know"
    if kind == "leak_safety":
        return ("leak" in low and "?" in low), "talks about the leak and asks a question"
    if kind == "leak_any":
        return ("?" in low and not low.startswith("and ")), "acknowledges, then asks"
    if kind == "request_ack":
        return bool(re.search(r"\b(yes|i'll|i will|booked|request)\b", low)), "confirms the request first"
    if kind.startswith("fact:"):
        return (bool(re.search(kind[5:], low)) and "(source" in low), "states the handbook fact and cites it"
    if kind == "handbook_pets":
        return (bool(re.search(r"50\s?(lb|pounds?)", low)) and "5. pets" in low), "answers from the handbook, cites 5. Pets"
    if kind == "parked":
        return ("keep" in low and "closed it" not in low), "keeps the leak request open"
    return True, ""


CALLS: list = []


def instrument():
    """Times every chat-model call and records its token usage."""
    from langchain_core.language_models.chat_models import BaseChatModel
    original = BaseChatModel.ainvoke

    async def ainvoke(self, *a, **k):
        t0 = time.monotonic()
        res = await original(self, *a, **k)
        usage = getattr(res, "usage_metadata", None) or {}
        CALLS.append({"model": getattr(self, "model_name", None) or getattr(self, "model", None),
                      "seconds": round(time.monotonic() - t0, 2),
                      "input": usage.get("input_tokens", 0), "output": usage.get("output_tokens", 0)})
        return res
    BaseChatModel.ainvoke = ainvoke


async def run_script(name, turns, url):
    from app.pipeline import handle_request_detailed
    from app.utils.conversation import conversation_id_for
    phone = "+15550" + str(uuid.uuid4().int)[:6]
    tid = "T-AB-" + uuid.uuid4().hex[:6]
    async with await psycopg.AsyncConnection.connect(url) as c:
        await c.execute("""INSERT INTO tenants (tenant_id, phone_or_email, tenant_phone, name, tenant_name, unit_id, property_id,
                           property_address, payment_status) VALUES (%s,%s,%s,'Test Tenant One','Test Tenant One','U-TEST-01',
                           'P-TEST-01','1 Test Street, Lahore','paid')""", (tid, phone, phone))
        await c.commit()
    conv = conversation_id_for("whatsapp", phone)
    out = []
    try:
        for text, kind in turns:
            before = len(CALLS)
            t0 = time.monotonic()
            r = await handle_request_detailed("whatsapp", phone.lstrip("+"), text, {"message_id": f"ab-{uuid.uuid4().hex[:6]}"})
            calls = CALLS[before:]
            ok, why = check(kind, r.final_response, r.escalation_reason)
            out.append({"tenant": text, "bot": r.final_response, "department": r.department,
                        "escalation": r.escalation_reason, "check": kind, "pass": ok, "why": why,
                        "seconds": round(time.monotonic() - t0, 2), "llm_calls": len(calls),
                        "llm_seconds": round(sum(c["seconds"] for c in calls), 2),
                        "input_tokens": sum(c["input"] for c in calls), "output_tokens": sum(c["output"] for c in calls)})
    finally:
        async with await psycopg.AsyncConnection.connect(url) as c:
            await c.execute("DELETE FROM escalation_audit_logs WHERE escalation_id IN (SELECT escalation_id FROM human_escalations "
                            "WHERE metadata->>'conversation_id' = %s)", (conv,))
            await c.execute("DELETE FROM human_escalations WHERE metadata->>'conversation_id' = %s", (conv,))
            await c.execute("DELETE FROM maintenance_tickets WHERE tenant_id = %s", (tid,))
            await c.execute("DELETE FROM conversation_messages WHERE conversation_id = %s", (conv,))
            await c.execute("DELETE FROM conversations WHERE conversation_id = %s", (conv,))
            for tbl in ("checkpoint_writes", "checkpoint_blobs", "checkpoints"):
                await c.execute(f"DELETE FROM {tbl} WHERE thread_id LIKE %s", (f"whatsapp:{phone.lstrip('+')}%",))
            await c.execute("DELETE FROM tenants WHERE tenant_id = %s", (tid,))
            await c.commit()
    return out


async def main(target: str, path: str):
    if target.startswith("openai:"):
        os.environ["LLM_PROVIDER"] = "openai"
        os.environ["OPENAI_MODEL"] = os.environ["OPENAI_MODEL_FAST"] = target.split(":", 1)[1]
        if not os.environ.get("OPENAI_API_KEY"):
            sys.exit("OPENAI_API_KEY is not set in .env.test")
    elif target == "groq":
        os.environ["LLM_PROVIDER"] = "groq"
    if target.startswith("openrouter:"):
        os.environ["LLM_PROVIDER"] = "openrouter"
        os.environ["OPENROUTER_MODEL"] = target.split(":", 1)[1]
        if not os.environ.get("OPENROUTER_API_KEY"):
            sys.exit("OPENROUTER_API_KEY is not set in .env.test")
    instrument()
    from app.core_workflows.maintenance.mcp_client import mcp_client
    await mcp_client.connect()
    url = os.environ["DATABASE_URL"]
    result = {"target": target, "scripts": {}}
    try:
        for name, turns in SCRIPTS.items():
            if name.startswith("policy_"):
                result["scripts"][name] = [t for q in turns for t in await run_script(name, [q], url)]
            else:
                result["scripts"][name] = await run_script(name, turns, url)
    finally:
        try:
            await mcp_client.disconnect()
        except Exception:
            pass
    turns = [t for s in result["scripts"].values() for t in s]
    result["summary"] = {
        "passed": sum(t["pass"] for t in turns), "turns": len(turns),
        "avg_seconds": round(sum(t["seconds"] for t in turns) / len(turns), 2),
        "max_seconds": max(t["seconds"] for t in turns),
        "avg_llm_seconds": round(sum(t["llm_seconds"] for t in turns) / len(turns), 2),
        "input_tokens": sum(t["input_tokens"] for t in turns), "output_tokens": sum(t["output_tokens"] for t in turns),
        "llm_calls": sum(t["llm_calls"] for t in turns),
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=1, ensure_ascii=False)
    print(json.dumps(result["summary"]))


if __name__ == "__main__":
    tgt = sys.argv[1] if len(sys.argv) > 1 else "groq"
    asyncio.run(main(tgt, sys.argv[2] if len(sys.argv) > 2 else f"ab_{re.sub(r'[^a-z0-9]+', '_', tgt.lower())}.json"))
