"""
Elarion Workflow Test Console -- saare workflows terminal se test karne ke liye.

Kahan rakhein:  langgraph_agent/elarion_cli.py
Kahan se chalayein:  cd langgraph_agent   (taake .env aur `app` package mil jayein)

Commands:
  python elarion_cli.py list
      -> saare testable workflows aur jobs ki list

  python elarion_cli.py chat [--user +92300XXXXXXX] [--channel whatsapp] [--new]
      -> Interactive chat poori pipeline ke through (Layer 2 orchestrator -> department).
         Har reply ke saath intent / urgency / action / active department dikhata hai.
         Chat ke andar:  /new  (fresh conversation)   /state  (saved graph state)
                         /user <id>  (dusra tenant ban jao)   exit

  python elarion_cli.py scenarios [--only maintenance] [--user +92300XXXXXXX]
      -> Pehle se likhi hui conversations khud chala kar PASS/FAIL report deta hai
         (maintenance, emergency, FAQ, pet policy, renewal, rent, Roman Urdu).

  python elarion_cli.py rent-reminder [--case all|paid|hold|day30|followup|escalate]
      -> Rent reminder graph ka decision logic DIRECT test (database writes mocked,
         koi message nahi jata). Bilkul safe.

  python elarion_cli.py job <job_name|all> [--date 2026-08-05] [--dry-run]
      -> Background jobs (rent_reminder_scan, lease_expiry_scan,
         renewal_reminder_scan, maintenance_sla_monitor) abhi isi waqt chalao.
         --dry-run: renewal reminders WhatsApp/Email par nahi jayenge (mock).
         NOTE: jobs database mein likhti hain -- Neon ki dev branch use karein.
"""
import warnings
import logging

warnings.filterwarnings("ignore")
logging.getLogger("langgraph").setLevel(logging.ERROR)

import argparse
import asyncio
import json
import os
import sys
import time
import uuid
from datetime import date, timedelta

# Windows console par Roman Urdu / emoji crash na ho
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from dotenv import load_dotenv

load_dotenv()

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(HERE, ".."))
for p in (HERE, PROJECT_ROOT):
    if p not in sys.path:
        sys.path.insert(0, p)

# ---------------------------------------------------------------- helpers ---

USE_COLOR = sys.stdout.isatty() and os.getenv("NO_COLOR") is None


def c(text, code):
    return f"\033[{code}m{text}\033[0m" if USE_COLOR else str(text)


def green(t): return c(t, "32")
def red(t): return c(t, "31")
def yellow(t): return c(t, "33")
def cyan(t): return c(t, "36")
def dim(t): return c(t, "2")


def short_json(obj, limit=1500):
    try:
        s = json.dumps(obj, indent=2, default=str, ensure_ascii=False)
    except Exception:
        s = str(obj)
    return s if len(s) <= limit else s[:limit] + "\n... (truncated)"


def extract_interrupt_payload(result):
    raw = result.get("__interrupt__")
    if isinstance(raw, (tuple, list)) and raw:
        first = raw[0]
        return getattr(first, "value", first)
    return raw


def turn_summary(result):
    resp = result.get("response")
    action = getattr(resp, "action_taken", None) if resp else None
    profile = result.get("user_profile") or {}
    return {
        "intent": result.get("intent"),
        "urgency": result.get("urgency"),
        "action": action,
        "active_department": result.get("active_department"),
        "tenant": profile.get("name") or profile.get("status"),
    }


def print_turn_meta(result, elapsed):
    s = turn_summary(result)
    parts = [f"{k}={v}" for k, v in s.items() if v is not None]
    print(dim(f"   [{' | '.join(parts)} | {elapsed:.1f}s]"))


# ------------------------------------------------------------ MCP lifecycle ---

async def connect_mcp():
    from app.core_workflows.maintenance.mcp_client import mcp_client as maintenance_mcp
    from app.core_workflows.faq.mcp_client import property_mcp_client as faq_mcp

    print(dim("MCP tools se connect ho raha hai..."))
    for name, client in (("maintenance", maintenance_mcp), ("faq/property", faq_mcp)):
        try:
            await client.connect()
            print(dim(f"  {green('OK')} {name} MCP"))
        except Exception as e:
            print(yellow(f"  WARN {name} MCP connect nahi hua: {e}"))
    return maintenance_mcp, faq_mcp


async def shutdown(clients):
    # Disconnect in reverse order of connect: anyio cancel scopes are LIFO.
    for client in reversed(clients):
        try:
            await client.disconnect()
        except Exception:
            pass
    try:
        from app.checkpointer import close_checkpointer
        await close_checkpointer()
    except Exception:
        pass


# ------------------------------------------------------------- chat mode ---

async def run_one_turn(channel, user_id, text, auto_approve=None):
    """Sends one message through the full pipeline, handling human-approval
    interrupts. auto_approve=None -> ask in terminal; 'yes'/'no' -> automatic."""
    from app.pipeline import invoke_pipeline, resume_pipeline

    t0 = time.perf_counter()
    result, config = await invoke_pipeline(channel=channel, user_id=user_id, raw_text=text)
    approvals = []

    while "__interrupt__" in result:
        payload = extract_interrupt_payload(result)
        print(yellow("\n   [PAUSED] Manager approval chahiye (human_approval_node):"))
        print(dim("   " + short_json(payload).replace("\n", "\n   ")))
        if auto_approve is None:
            decision = input(yellow("   Approve? (yes/no): ")).strip().lower() or "no"
        else:
            decision = auto_approve
            print(yellow(f"   Auto-decision: {decision}"))
        approvals.append(decision)
        result, config = await resume_pipeline(config, decision)

    return result, config, time.perf_counter() - t0, approvals


async def chat_mode(args):
    clients = await connect_mcp()
    channel = args.channel
    user_id = args.user or (f"cli_{uuid.uuid4().hex[:6]}" if args.new else "terminal_user")

    print(cyan(f"\nElarion chat -- channel={channel} user={user_id}"))
    print(dim("Commands: /new  /state  /user <id>  exit\n"))

    try:
        while True:
            try:
                text = input(green("You: ")).strip()
            except EOFError:
                break
            if not text:
                continue
            if text.lower() in ("exit", "quit"):
                break
            if text == "/new":
                user_id = f"cli_{uuid.uuid4().hex[:6]}"
                print(dim(f"   Nayi conversation shuru: user={user_id}"))
                continue
            if text.startswith("/user "):
                user_id = text.split(" ", 1)[1].strip()
                print(dim(f"   Ab aap ho: user={user_id}"))
                continue
            if text == "/state":
                from app.pipeline import get_pipeline_graph
                graph = await get_pipeline_graph()
                snap = await graph.aget_state({"configurable": {"thread_id": f"{channel}:{user_id}"}})
                vals = dict(snap.values or {})
                vals.pop("request", None)
                print(dim(short_json(vals, 3000)))
                print(dim(f"   next nodes: {snap.next}"))
                continue
            try:
                result, _, elapsed, _ = await run_one_turn(channel, user_id, text)
                reply = result.get("final_response") or short_json(result)
                print(cyan("Elarion: ") + str(reply))
                print_turn_meta(result, elapsed)
            except Exception as e:
                print(red(f"   ERROR: {type(e).__name__}: {e}"))
    finally:
        await shutdown(clients)
        print("Goodbye!")


# -------------------------------------------------------- scenarios mode ---

# expect_intent: first-turn intent jo hona chahiye (koi bhi ek match ho to PASS)
# expect_urgency: optional -- first-turn urgency
SCENARIOS = [
    {
        "name": "maintenance_basic",
        "group": "maintenance",
        "turns": [
            "My kitchen sink is leaking under the cabinet",
            "Yes, you can enter when I'm not home",
            "No pets",
        ],
        "expect_intent": ["maintenance"],
    },
    {
        "name": "maintenance_emergency_gas",
        "group": "maintenance",
        "turns": ["I smell gas in my apartment, it's very strong"],
        "expect_intent": ["maintenance", "emergency"],
        "expect_urgency": ["emergency"],
    },
    {
        "name": "maintenance_roman_urdu",
        "group": "maintenance",
        "turns": ["Mere bathroom ka nalka toot gaya hai, pani bahar aa raha hai"],
        "expect_intent": ["maintenance"],
    },
    {
        "name": "emergency_roman_urdu",
        "group": "maintenance",
        "turns": ["Kitchen mein gas ki boo aa rahi hai, jaldi kisi ko bhejo"],
        "expect_intent": ["maintenance", "emergency"],
        "expect_urgency": ["emergency"],
    },
    {
        "name": "faq_pet_policy",
        "group": "faq",
        "turns": ["What is your pet policy? Can I keep a cat?"],
        "expect_intent": ["faq"],
    },
    {
        "name": "faq_rent_payment",
        "group": "faq",
        "turns": ["How do I pay my rent online?"],
        "expect_intent": ["faq", "billing"],
    },
    {
        "name": "property_search",
        "group": "faq",
        "turns": ["Do you have any 2 bedroom flats available for rent?"],
        "expect_intent": ["faq", "leasing", "property_search"],
    },
    {
        "name": "lease_renewal",
        "group": "renewal",
        "turns": ["My lease ends next month, I want to renew it for another year"],
        "expect_intent": ["rent_renewal", "lease_renewal"],
    },
    {
        "name": "rent_overdue_question",
        "group": "rent",
        "turns": ["I got a reminder that my rent is overdue, I will pay on Friday"],
        "expect_intent": ["rent_reminder", "rent_overdue", "billing", "faq"],
    },
]


async def scenarios_mode(args):
    clients = await connect_mcp()
    results = []
    selected = [s for s in SCENARIOS if not args.only or s["group"] == args.only or s["name"] == args.only]

    try:
        for sc in selected:
            user_id = args.user or f"test_{sc['name']}_{uuid.uuid4().hex[:4]}"
            print(cyan(f"\n=== {sc['name']}  (user={user_id}) ==="))
            first = None
            error = None
            approvals = []
            for i, text in enumerate(sc["turns"]):
                print(green("You: ") + text)
                try:
                    result, _, elapsed, appr = await run_one_turn(
                        args.channel, user_id, text, auto_approve=args.approve
                    )
                    approvals += appr
                except Exception as e:
                    error = f"{type(e).__name__}: {e}"
                    print(red(f"   ERROR: {error}"))
                    break
                print(cyan("Elarion: ") + str(result.get("final_response")))
                print_turn_meta(result, elapsed)
                if i == 0:
                    first = turn_summary(result)

            checks = []
            if error:
                checks.append(("no_error", False, error))
            elif first:
                ok = first["intent"] in sc["expect_intent"]
                checks.append(("intent", ok, f"got={first['intent']} expected={sc['expect_intent']}"))
                if "expect_urgency" in sc:
                    ok_u = str(first["urgency"]) in sc["expect_urgency"]
                    checks.append(("urgency", ok_u, f"got={first['urgency']} expected={sc['expect_urgency']}"))
            passed = all(ok for _, ok, _ in checks)
            for name, ok, detail in checks:
                print(f"   {green('PASS') if ok else red('FAIL')} {name}: {detail}")
            if approvals:
                print(dim(f"   approvals: {approvals}"))
            results.append((sc["name"], passed))
    finally:
        await shutdown(clients)

    print(cyan("\n=== SUMMARY ==="))
    for name, ok in results:
        print(f"  {green('PASS') if ok else red('FAIL')}  {name}")
    n_pass = sum(1 for _, ok in results if ok)
    print(f"\n  {n_pass}/{len(results)} passed")
    return 0 if n_pass == len(results) else 1


# ---------------------------------------------------- rent reminder mode ---

def install_outbound_mocks(sent_log=None):
    """Replaces every outbound channel used by jobs / rent reminder with a mock:
    tenant notices (WhatsApp/Email) and manager webhook alerts. Nothing leaves
    the machine. Returns the list that records each mocked send."""
    sent_log = [] if sent_log is None else sent_log
    import app.core_workflows.rent_reminder.notifications as rr_notif
    import app.core_workflows.rent_renewal.renewal_reminder.service as renewal_service
    from app.core_workflows.rent_renewal.renewal_reminder.channels import _dispatch_mock
    from app.jobs.alerts import AlertService

    async def fake_dispatch(recipient, subject, body, channel="email"):
        sent_log.append({"channel": channel, "recipient": recipient, "subject": subject})
        res = _dispatch_mock(recipient, subject, body, channel=channel)
        res["status"] = "MOCKED"
        return res

    def fake_webhook(message, metadata):
        sent_log.append({"channel": "manager_webhook", "message": message})
        return "DISPATCHED"

    rr_notif.dispatch_reminder = fake_dispatch
    renewal_service.dispatch_reminder = fake_dispatch
    AlertService._post_team_webhook = staticmethod(fake_webhook)
    return sent_log


def rent_reminder_mode(args):
    """Pure decision-logic test of the rent_reminder graph. DB writes are
    replaced with a no-op so nothing is changed and nothing is sent."""
    import app.core_workflows.rent_reminder.nodes as rr_nodes
    from app.core_workflows.rent_reminder.graph import build_rent_reminder_graph

    db_calls = []
    rr_nodes.update_tenant_reminder_status = lambda **kw: db_calls.append(kw)
    sent = install_outbound_mocks()
    graph = build_rent_reminder_graph()

    today = date(2026, 8, 5)
    d = lambda n: (today - timedelta(days=n)).isoformat()
    base = {
        "tenant_id": "T-TEST",
        "tenant_name": "Test Tenant",
        "tenant_phone": "+920000000000",
        "property_address": "Unit 204, Test Tower",
        "rent_amount": 45000.0,
        "current_date": today.isoformat(),
        "reminder_30_sent_at": None,
        "reminder_5_sent_at": None,
        "response_received": False,
        "human_escalated": False,
        "manual_hold": False,
        "payment_status": "overdue",
        "last_reminder_status": "none",
    }
    cases = {
        "paid":     ({"rent_due_date": d(2), "payment_status": "paid"}, "SKIP"),
        "hold":     ({"rent_due_date": d(2), "manual_hold": True}, "SKIP"),
        "day30":    ({"rent_due_date": d(0)}, "SEND_REMINDER"),
        "followup": ({"rent_due_date": d(3), "reminder_30_sent_at": d(3)}, "SEND_FOLLOWUP"),
        "escalate": ({"rent_due_date": d(7), "reminder_30_sent_at": d(7)}, "ESCALATE"),
        # 8 days overdue, Reminder #1 never sent -> notice now + immediate manager flag
        "overdue_no_reminder": ({"rent_due_date": d(8)}, "SEND_REMINDER_AND_ESCALATE"),
        "already_escalated": ({"rent_due_date": d(10), "reminder_30_sent_at": d(10),
                               "reminder_5_sent_at": d(6), "human_escalated": True}, "SKIP"),
    }
    names = list(cases) if args.case == "all" else [args.case]

    passed = 0
    for name in names:
        overrides, expected = cases[name]
        db_calls.clear()
        sent.clear()
        state = {**base, **overrides, "logs": []}
        out = graph.invoke(state)
        ok = out.get("action") == expected
        if expected == "SEND_REMINDER_AND_ESCALATE":
            ok = ok and out.get("human_escalated") is True and \
                any(m.get("channel") == "whatsapp" for m in sent) and \
                any(m.get("channel") == "manager_webhook" for m in sent)
        passed += ok
        print(f"{green('PASS') if ok else red('FAIL')}  {name:<18} action={out.get('action')}  expected={expected}")
        for line in out.get("logs", []):
            print(dim(f"      {line}"))
        if sent:
            print(dim(f"      notification_status={out.get('notification_status')}  (mocked sends) {sent}"))
        if db_calls:
            print(dim(f"      (mocked DB write) {db_calls[-1]}"))
    print(f"\n{passed}/{len(names)} passed")
    return 0 if passed == len(names) else 1


# --------------------------------------------------------------- job mode ---

async def job_mode(args):
    from app.jobs.registry import JOB_REGISTRY, run_registered_job

    if args.dry_run:
        sent = install_outbound_mocks()
        print(yellow("DRY-RUN: rent/renewal reminders aur manager alerts bheje nahi jayenge "
                     "(DB writes phir bhi hongi)."))

    names = list(JOB_REGISTRY) if args.name == "all" else [args.name]
    for name in names:
        if name not in JOB_REGISTRY:
            print(red(f"Unknown job '{name}'. Options: {', '.join(JOB_REGISTRY)}"))
            return 1
        kwargs = {}
        if name == "rent_reminder_scan" and args.date:
            kwargs["current_date_str"] = args.date
        print(cyan(f"\n=== job: {name} ==="))
        try:
            telemetry = await run_registered_job(name, **kwargs)
            status = telemetry.get("status")
            print((green if status == "SUCCESS" else red)(f"status={status} attempts={telemetry.get('attempts')} "
                                                         f"duration={telemetry.get('duration_ms')}ms"))
            print(short_json(telemetry.get("result_summary"), 4000))
            if telemetry.get("error"):
                print(red(f"error: {telemetry['error']}"))
        except Exception as e:
            print(red(f"ERROR: {type(e).__name__}: {e}"))
        if args.dry_run and sent:
            print(yellow(f"   [DRY-RUN] {len(sent)} mocked send(s): {short_json(sent, 1500)}"))
            sent.clear()

    try:
        from app.checkpointer import close_checkpointer
        await close_checkpointer()
    except Exception:
        pass
    return 0


# --------------------------------------------------------------- list mode ---

def list_mode(_args):
    print(cyan("Chat workflows (python elarion_cli.py chat / scenarios):"))
    print("  maintenance   -> 11-node graph, human approval interrupt")
    print("  faq           -> Pinecone RAG + property search MCP")
    print("  rent_renewal  -> intent classification (renew / vacate / negotiate)")
    print("  rent_reminder -> tenant rent message route")
    print("  fallback      -> unknown contact / escalation")
    print(cyan("\nScenario groups:"), ", ".join(sorted({s['group'] for s in SCENARIOS})))
    print(cyan("Scenarios:"), ", ".join(s["name"] for s in SCENARIOS))
    print(cyan("\nRent reminder logic cases (python elarion_cli.py rent-reminder):"))
    print("  paid, hold, day30, followup, escalate, overdue_no_reminder, already_escalated")
    print(cyan("\nBackground jobs (python elarion_cli.py job <name>):"))
    try:
        from app.jobs.registry import JOB_REGISTRY
        for name, info in JOB_REGISTRY.items():
            print(f"  {name:<24} {info.get('default_cadence', ''):<18} {info.get('description', '')}")
    except Exception as e:
        print(yellow(f"  (job registry load nahi hui: {e})"))


# ---------------------------------------------------------------- main ---

def main():
    parser = argparse.ArgumentParser(description="Elarion workflow test console")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("list")

    p_chat = sub.add_parser("chat")
    p_chat.add_argument("--user", help="tenant ka phone/email jo DB mein hai (warna guest)")
    p_chat.add_argument("--channel", default="terminal")
    p_chat.add_argument("--new", action="store_true", help="purani saved conversation ke bajaye fresh start")

    p_sc = sub.add_parser("scenarios")
    p_sc.add_argument("--only", help="group (maintenance/faq/renewal/rent) ya scenario name")
    p_sc.add_argument("--user", help="saare scenarios is tenant ke taur par chalao")
    p_sc.add_argument("--channel", default="terminal")
    p_sc.add_argument("--approve", default="yes", choices=["yes", "no"], help="vendor approval auto-answer")

    p_rr = sub.add_parser("rent-reminder")
    p_rr.add_argument("--case", default="all",
                      choices=["all", "paid", "hold", "day30", "followup", "escalate",
                               "overdue_no_reminder", "already_escalated"])

    p_job = sub.add_parser("job")
    p_job.add_argument("name", help="job name ya 'all'")
    p_job.add_argument("--date", help="rent_reminder_scan ke liye date (YYYY-MM-DD)")
    p_job.add_argument("--dry-run", action="store_true")

    args = parser.parse_args()

    if args.cmd == "list":
        list_mode(args)
        return 0
    if args.cmd == "rent-reminder":
        return rent_reminder_mode(args)
    if args.cmd == "chat":
        asyncio.run(chat_mode(args))
        return 0
    if args.cmd == "scenarios":
        return asyncio.run(scenarios_mode(args))
    if args.cmd == "job":
        return asyncio.run(job_mode(args))


if __name__ == "__main__":
    try:
        sys.exit(main() or 0)
    except KeyboardInterrupt:
        print("\nGoodbye!")
