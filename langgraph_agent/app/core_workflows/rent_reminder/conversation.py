"""
A tenant talking to us about rent (P5-5).

  * "How much do I owe?" / "When is my rent due?" -> the real balance, due date,
    days overdue, the next rent and the company's payment methods (Neon ledger);
  * "I paid" -> a CLAIMED payment for staff to confirm or reject, a team alert,
    and a reply that says so: a payment is never called confirmed until staff
    confirm it (P5-6). A second message while a claim is open is added to it;
  * "I'll pay on Friday" -> noted on the charge for the property team;
  * no active lease, or the ledger can't be read -> honest hand-off to a person.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import date, timedelta
from typing import Any, Dict, Optional

from app.core_workflows.rent_reminder import ledger
from app.core_workflows.rent_reminder.messages import CLAIM_HINT, first_name, methods_line
from app.core_workflows.rent_renewal.lease_context import nice_date
from app.money import format_money

logger = logging.getLogger(__name__)

_NEG = r"(?:not|n't|never|haven't|havent|didn't|didnt|nahi|nahin)"
CLAIM_RE = re.compile(
    r"\b(?:i\s*(?:have\s+|'ve\s+|ve\s+)?(?:already\s+|just\s+)?(?:paid|sent|transferred|deposited|cleared)"
    r"|(?:rent|payment)\s+(?:is\s+|has\s+been\s+|was\s+)?(?:paid|done|made|sent|transferred|cleared|completed)"
    r"|(?:made|done|sent|completed)\s+(?:the\s+|my\s+)?(?:rent\s+)?payment"
    r"|paid\s+(?:the|my|this\s+month'?s?)\s+rent"
    r"|(?:ada|jama)\s+kar\s*(?:diya|di|diye|dia)|bhej\s*(?:diya|di|diye|dia)|transfer\s+kar\s*(?:diya|di|dia))\b",
    re.IGNORECASE)
PROMISE_RE = re.compile(
    r"\b(?:i\s*(?:will|'ll|ll|shall|can|am\s+going\s+to|'m\s+going\s+to)\s+(?:pay|send|transfer|clear)"
    r"|pay\s+(?:it\s+|the\s+rent\s+|my\s+rent\s+)?(?:on|by|next|tomorrow|today|this|after)"
    r"|(?:kal|parson|agle)\s+\w*\s*(?:ada|de\s+dun|kar\s+dun|bhej))\b",
    re.IGNORECASE)
QUESTION_RE = re.compile(r"^\s*(?:have|did|has|was|is|do|does|can|when|how|what|where)\b|\?\s*$", re.IGNORECASE)
REF_RE = re.compile(r"\b(?:ref(?:erence)?|tid|trx|txn|transaction(?:\s+id)?|receipt)\s*(?:no\.?|number|#|id)?\s*[:#-]?\s*"
                    r"([A-Za-z0-9][A-Za-z0-9-]{3,})", re.IGNORECASE)
AMOUNT_RE = re.compile(r"(?<![\w.])(?:[A-Za-z]{3}\s*|[$£€₹]\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(k\b)?", re.IGNORECASE)
METHODS = {"bank transfer": "bank transfer", "bank": "bank transfer", "jazzcash": "JazzCash", "jazz cash": "JazzCash",
           "easypaisa": "Easypaisa", "easy paisa": "Easypaisa", "cash": "cash", "card": "card", "cheque": "cheque",
           "check": "cheque", "online": "online transfer", "raast": "Raast", "ibft": "bank transfer"}


def classify(text: str) -> str:
    """'claim' | 'promise' | 'question'."""
    t = (text or "").strip()
    if CLAIM_RE.search(t) and not re.search(_NEG + r"\s+(?:\w+\s+)?(?:paid|sent|transferred)", t, re.IGNORECASE) \
            and not QUESTION_RE.search(t):
        return "claim"
    if PROMISE_RE.search(t):
        return "promise"
    return "question"


def parse_claim(text: str, today: Optional[date] = None) -> Dict[str, Any]:
    """amount / reference / method / paid_on, when the tenant said them."""
    today = today or date.today()
    out: Dict[str, Any] = {"amount": None, "reference": None, "method": None, "paid_on": None}
    t = text or ""
    m = REF_RE.search(t)
    if m:
        out["reference"] = m.group(1)
        t = t[:m.start()] + " " + t[m.end():]
    low = t.lower()
    for k, v in METHODS.items():
        if re.search(rf"\b{re.escape(k)}\b", low):
            out["method"] = v
            break
    if "yesterday" in low or re.search(r"\bkal\b", low):
        out["paid_on"] = today - timedelta(days=1)
    elif "today" in low or re.search(r"\baaj\b", low):
        out["paid_on"] = today
    for m in AMOUNT_RE.finditer(t):
        whole = int(m.group(1).replace(",", ""))
        value = whole + (int(m.group(2)) / (10 ** len(m.group(2))) if m.group(2) else 0)
        if m.group(3):
            value *= 1000
        if value >= 10 and not re.match(r"(?:19|20)\d\d$", m.group(1)):  # skip years
            out["amount"] = round(value, 2)
            break
    return out


def next_due_date(lease: Dict[str, Any], today: date) -> Optional[date]:
    start = ledger._to_date(lease.get("lease_start_date"))
    if not start:
        return None
    day = int(lease["rules"].get("due_day") or start.day)
    for dm in (0, 1, 2):
        y, mth = today.year, today.month + dm
        if mth > 12:
            y, mth = y + 1, mth - 12
        d = ledger.due_date_in_month(y, mth, day)
        if d >= today and d >= start:
            return d
    return None


def _balance_text(acc: Dict[str, Any], today: date) -> str:
    cur, place = acc["currency"], acc["lease"].get("property_address") or "your home"
    parts = []
    if acc["open_charges"]:
        oldest = acc["open_charges"][0]
        due = ledger._to_date(oldest["due_date"])
        days = (today - due).days
        when = ("is due today" if days == 0 else f"is due on {nice_date(str(due))}" if days < 0
                else f"was due on {nice_date(str(due))} ({days} day{'s' if days != 1 else ''} ago)")
        lead = f"your rent balance for {place} is {format_money(acc['balance'], cur)}."
        if len(acc["open_charges"]) == 1:
            parts.append(lead + f" Your rent of {format_money(oldest['balance'], cur)} {when}.")
        else:
            parts.append(lead + f" The oldest unpaid rent ({format_money(oldest['balance'], cur)}) {when}.")
    else:
        parts.append(f"you have no rent outstanding for {place}.")
        nxt = next_due_date(acc["lease"], today)
        if nxt and acc["lease"].get("monthly_rent") is not None:
            parts.append(f"Your next rent of {format_money(acc['lease']['monthly_rent'], cur)} is due on {nice_date(str(nxt))}.")
    return " ".join(parts)


def _claims_text(acc: Dict[str, Any]) -> str:
    claims = acc.get("pending_claims") or []
    if not claims:
        return ""
    c = claims[0]
    amt = format_money(c["amount"], c["currency"]) if c.get("amount") is not None else "a payment"
    return (f"We have your message that you paid {amt} ({nice_date(str(c['created_at'])[:10])}); our team is "
            "checking it and will confirm. Until then it isn't counted in your balance.")


def _norm(text: Optional[str]) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip().lower()


def is_duplicate_claim(existing: Dict[str, Any], claim: Dict[str, Any], text: str) -> bool:
    """The same payment told twice (a resent message, or Meta replaying a webhook):
    same reference (case-insensitive), or with no reference on either side, the
    same message text. A different reference is a different payment."""
    ref_old, ref_new = _norm(existing.get("reference")), _norm(claim.get("reference"))
    if ref_old and ref_new:
        return ref_old == ref_new
    texts = [_norm(m.get("text")) for m in ((existing.get("details") or {}).get("messages") or [])]
    texts.append(_norm(existing.get("claim_text")))
    return _norm(text) in texts


_MERGE_SQL = """UPDATE rent_payments SET amount = COALESCE(amount, %s), reference = COALESCE(reference, %s),
                      method = COALESCE(method, %s), paid_on = COALESCE(paid_on, %s),
                      details = jsonb_set(COALESCE(details, '{}'::jsonb), '{messages}',
                                          COALESCE(details->'messages', '[]'::jsonb) || %s::jsonb),
                      updated_at = now()
               WHERE payment_id = %s AND status = 'CLAIMED'"""


async def _merge_or_skip(cur, row: Dict[str, Any], claim, text, channel) -> Dict[str, Any]:
    if is_duplicate_claim(row, claim, text):
        logger.info("[rent] duplicate payment claim for payment #%s ignored", row["payment_id"])
        return {"payment_id": row["payment_id"], "updated": True, "duplicate": True}
    await cur.execute(_MERGE_SQL, (claim["amount"], claim["reference"], claim["method"], claim["paid_on"],
                                   json.dumps([{"text": text[:1000], "channel": channel}]), row["payment_id"]))
    return {"payment_id": row["payment_id"], "updated": True}


async def _create_claim(acc, charge, claim, text, channel, contact) -> Dict[str, Any]:
    """One open claim per tenant. A per-tenant lock plus a re-check inside the same
    transaction stops two copies of a message (arriving together) from both inserting."""
    import psycopg
    from psycopg.rows import dict_row
    tenant_id = acc["lease"]["tenant_id"]
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"rent_claim:{tenant_id}",))
            await cur.execute("SELECT payment_id, reference, claim_text, details FROM rent_payments "
                              "WHERE tenant_id = %s AND status = 'CLAIMED' ORDER BY created_at LIMIT 1 FOR UPDATE",
                              (tenant_id,))
            row = await cur.fetchone()
            if row:
                result = await _merge_or_skip(cur, row, claim, text, channel)
            else:
                await cur.execute(
                    """INSERT INTO rent_payments (charge_id, lease_id, tenant_id, amount, currency, method, reference, paid_on,
                                                  status, source, claim_text, channel, contact, details)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'CLAIMED', 'tenant_claim', %s, %s, %s, %s)
                       RETURNING payment_id""",
                    (charge["charge_id"] if charge else None, acc["lease"]["lease_id"], tenant_id,
                     claim["amount"], acc["currency"], claim["method"], claim["reference"], claim["paid_on"], text[:1000],
                     channel, contact, json.dumps({"messages": [{"text": text[:1000], "channel": channel}]})))
                result = {"payment_id": (await cur.fetchone())["payment_id"], "updated": False}
        await conn.commit()
    return result


async def _add_to_claim(payment_id: int, claim, text, channel) -> Dict[str, Any]:
    import psycopg
    from psycopg.rows import dict_row
    async with await psycopg.AsyncConnection.connect(ledger._url()) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            await cur.execute("SELECT payment_id, reference, claim_text, details FROM rent_payments "
                              "WHERE payment_id = %s AND status = 'CLAIMED' FOR UPDATE", (payment_id,))
            row = await cur.fetchone()
            result = (await _merge_or_skip(cur, row, claim, text, channel) if row
                      else {"payment_id": payment_id, "updated": True})
        await conn.commit()
    return result


def _alert_claim(payment: Dict[str, Any], acc, charge, claim, text, channel) -> str:
    from app.jobs.alerts import alert_service
    lease = acc["lease"]
    amount = format_money(claim["amount"], acc["currency"]) if claim.get("amount") is not None else "an unstated amount"
    try:
        rec = alert_service.send_payment_claim_alert(
            payment_id=payment["payment_id"], tenant_name=lease.get("tenant_name"), tenant_id=lease["tenant_id"],
            lease_id=lease["lease_id"], property_address=lease.get("property_address"), amount_text=amount,
            reference=claim.get("reference"), method=claim.get("method"),
            due_text=(f"rent of {format_money(charge['balance'], acc['currency'])} due {nice_date(str(charge['due_date']))}"
                      if charge else "no open rent charge"),
            tenant_text=text, channel=channel, update=payment["updated"])
        return rec.get("status", "FAILED")
    except Exception as e:
        logger.warning("[rent] claim alert failed: %s", e)
        return "FAILED"


async def answer(profile: Dict[str, Any], text: str, channel: str, contact: str,
                 today: Optional[date] = None) -> Dict[str, Any]:
    """{'reply', 'handoff' (None | 'no_lease' | 'unavailable'), 'kind', 'payment_id', 'alert'}."""
    tenant_id = profile.get("user_id")
    try:
        acc = await ledger.tenant_account(tenant_id)
    except Exception as e:
        logger.error("[rent] account for %s unreadable: %s", tenant_id, e)
        return {"reply": ("I couldn't open your rent account just now. I've passed your message to a member of our "
                          "property team, who will get back to you."), "handoff": "unavailable", "kind": "error"}
    if not acc:
        return {"reply": ("I couldn't find an active lease for your account, so I can't show a rent balance here. "
                          "I've passed your message to our property team, who will get back to you."),
                "handoff": "no_lease", "kind": "no_lease"}

    today = today or ledger.local_today(acc["lease"].get("company_timezone"))
    first = first_name(acc["lease"].get("tenant_name") or profile.get("name"))
    kind = classify(text)
    pay = methods_line(acc.get("payment_methods"))
    charge = acc["open_charges"][0] if acc["open_charges"] else None

    if kind == "claim":
        claim = parse_claim(text, today)
        pending = acc.get("pending_claims") or []
        payment = (await _add_to_claim(pending[0]["payment_id"], claim, text, channel) if pending
                   else await _create_claim(acc, charge, claim, text, channel, contact))
        if payment.get("duplicate"):
            ref = f" (reference {claim['reference']})" if claim.get("reference") else ""
            return {"reply": (f"Thanks, {first}. I already have this payment{ref}. Our team is checking it, "
                              "and I'll message you here once it's confirmed."),
                    "handoff": None, "kind": "claim", "payment_id": payment["payment_id"], "alert": "DUPLICATE"}
        alert = _alert_claim(payment, acc, charge, claim, text, channel)
        what = format_money(claim["amount"], acc["currency"]) if claim.get("amount") is not None else "your rent"
        extra = "".join([f" by {claim['method']}" if claim.get("method") else "",
                         f" (reference {claim['reference']})" if claim.get("reference") else ""])
        if payment["updated"]:
            lead = f"Thanks, {first}. I've added this to the payment you told us about earlier{extra}."
        else:
            lead = f"Thanks, {first}. I've recorded that you paid {what}{extra}."
        still = (f" Until they do, your balance still shows {format_money(acc['balance'], acc['currency'])}."
                 if acc["balance"] > 0 else "")
        reply = (f"{lead} Our team will check it and confirm.{still} I'll message you here once it's confirmed.")
        return {"reply": reply, "handoff": None, "kind": "claim", "payment_id": payment["payment_id"], "alert": alert}

    if kind == "promise" and charge:
        await ledger.add_note(charge["charge_id"], {"type": "tenant_promise", "text": text[:500], "channel": channel,
                                                    "at": ledger.now_utc().isoformat()})
        reply = (f"Thanks for letting us know, {first}. I've noted your message for your property team. "
                 f"{_balance_text(acc, today)[0].upper()}{_balance_text(acc, today)[1:]} {pay}").strip()
        return {"reply": reply, "handoff": None, "kind": "promise"}

    body = _balance_text(acc, today)
    reply = " ".join(x for x in (f"Hi {first}, {body}", _claims_text(acc),
                                  pay if acc["open_charges"] else "",
                                  CLAIM_HINT if acc["open_charges"] and not acc.get("pending_claims") else "") if x)
    return {"reply": reply, "handoff": None, "kind": "question"}
