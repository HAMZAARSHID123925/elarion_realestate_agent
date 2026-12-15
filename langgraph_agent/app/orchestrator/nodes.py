import json
import logging
import re

from app.constants import (
    is_emergency_text, wants_human, normalize_urgency, URGENCY_LOW, URGENCY_MEDIUM, URGENCY_HIGH, URGENCY_EMERGENCY,
    wants_ticket_status,
    wants_overall_status,
    is_policy_question,
    is_info_question,
)
from typing import Dict, Any, Literal
from pydantic import BaseModel, Field
from langchain_groq import ChatGroq
from app.utils.llm_cache import cached_llm

from app.orchestrator.state import OrchestratorState
from app.orchestrator.schemas import UnifiedResponse
from app.orchestrator.rate_limiter import groq_queue
# Same MCP client singleton the maintenance workflow already uses for
# lookup_tenant / create_ticket / assign_vendor -- it is connected once at
# process startup by whatsapp_server.py / vapi_server.py, so reusing it here
# avoids opening a second stdio connection to mcp_server.py.
from app.core_workflows.maintenance.mcp_client import mcp_client

logger = logging.getLogger(__name__)

# Initialize LLM
# Model selection (2026-08-23 — confirmed working with structured output on this Groq key):
#
#  PRIMARY  → qwen/qwen3.6-27b      : Groq-native, tool-calling capable, generous rate limits ✅
#  FALLBACK → openai/gpt-oss-120b   : Most capable, use if Qwen hits limits
#
# ❌ groq/compound / groq/compound-mini do NOT support tool calling (needed for structured output)
# ❌ llama-3.3-70b-versatile / llama-3.1-70b-versatile — deprecated on this account
PRIMARY_MODEL = "openai/gpt-oss-120b"
FALLBACK_MODEL = "openai/gpt-oss-20b"

def get_llm():
    return cached_llm(ChatGroq, model=PRIMARY_MODEL, temperature=0, max_tokens=600)


# --- Deterministic intent keywords (used after the LLM AND when it fails) ---
# Lease renewal -> rent_renewal department
RENEWAL_KEYWORDS = [
    "renew", "renewal", "lease ends", "lease is ending", "lease ending", "lease expires",
    "lease expiring", "extend my lease", "extend the lease", "lease extension",
    "lease khatam", "lease barha", "agreement renew", "muahida",
]
# Overdue rent / reminder replies -> rent_reminder department
RENT_REMINDER_KEYWORDS = [
    "rent is overdue", "rent overdue", "overdue rent", "late rent", "rent is late",
    "rent reminder", "reminder that my rent", "will pay on", "pay my rent on", "pay rent on",
    "kiraya late", "kiraya baqi", "kiraya der", "kiraya agle",
    # P5-5: balance questions and payment claims
    "how much do i owe", "how much rent do i owe", "how much is my rent", "how much do i have to pay",
    "my balance", "rent balance", "outstanding rent", "outstanding balance", "rent due", "is my rent due",
    "i paid", "i have paid", "i've paid", "i already paid", "i have already paid", "paid the rent", "paid my rent",
    "rent is paid", "rent has been paid", "payment done", "payment is done", "payment made", "made the payment",
    "transferred the rent", "sent the rent", "kiraya ada", "kiraya jama", "kiraya bhej", "kitna kiraya",
]
# Repair words for the LLM-down fallback (English + Roman Urdu)
FALLBACK_MAINTENANCE_KEYWORDS = [
    "leak", "broken", "repair", "door", "lock", "paint", "cool", "heat", "plumb", "water",
    "window", "not working", "sink", "toilet", "tap", "faucet", "pipe", "electric", "light",
    "nalka", "toot", "tota", "toota", "kharab", "khrab", "pani", "paani", "bijli", "marammat",
]


def keyword_rent_intent(raw_lower: str):
    """Returns 'rent_renewal' / 'rent_reminder' when the text clearly asks for one, else None.
    Whole-phrase match, so "pay my rent on" does not fire on "pay my rent online"."""
    if _RENT_REMINDER_RE.search(raw_lower):
        return "rent_reminder"
    if _RENEWAL_RE.search(raw_lower):
        return "rent_renewal"
    return None


def _phrase_re(phrases):
    # Phrases must start on a word boundary. Phrases ending in a short word
    # (" on") must also end on one; others may prefix-match ("renew" -> "renewal").
    parts = [re.escape(p) + (r"(?!\w)" if p.endswith(" on") else "") for p in phrases]
    return re.compile(r"(?<!\w)(?:" + "|".join(parts) + r")")


_RENT_REMINDER_RE = _phrase_re(RENT_REMINDER_KEYWORDS)
_RENEWAL_RE = _phrase_re(RENEWAL_KEYWORDS)

# --- Pydantic Schema for Unified Structured Output ---

class ClassificationResult(BaseModel):
    intent: Literal["maintenance", "rent_renewal", "rent_reminder", "leasing", "billing", "faq", "general"] = Field(
        description="The primary intent of the user's message. Use 'faq' for informational "
                    "questions about policies, processes, or the property (e.g. 'what's the "
                    "rent payment process', 'what are the pool hours') that are not themselves "
                    "a maintenance issue, a lease/billing transaction, or a general inquiry."
    )
    urgency: Literal["emergency", "high", "medium", "low"] = Field(
        description="The urgency of the request. 'high' should only be used for active danger or ongoing damage (e.g., active leak, fire)."
    )
    entities: Dict[str, str] = Field(
        description="Relevant details as string key-value pairs (e.g., {'location': 'kitchen', 'issue': 'burst pipe', 'budget': '200 lakhs'}). Empty if nothing to extract."
    )

# --- Async Nodes ---

async def identification_node(state: OrchestratorState) -> Dict[str, Any]:
    """
    Identifies the user from the real tenant database via the maintenance MCP
    server's lookup_tenant tool (same DB the maintenance workflow already uses).
    Fail-closed implementation: defaults to unknown/guest unless a strict match is found,
    and any DB/connection error also falls back to guest rather than raising --
    identification must never crash the pipeline.
    """
    # 1. Thread persistence: retain previously verified tenant identity on this conversation thread
    prev_profile = state.get("user_profile")
    if prev_profile and prev_profile.get("status") == "known":
        logger.info(f"Identified User: Retaining verified tenant ({prev_profile.get('user_id')}) from thread state")
        return {"user_profile": prev_profile}

    user_id = state["request"].user_id

    tenant = None
    try:
        result_json = await mcp_client.call_tool("lookup_tenant", {"phone_or_email": user_id})
        if isinstance(result_json, dict):
            result = result_json
        elif isinstance(result_json, str) and result_json.strip():
            result = json.loads(result_json)
        else:
            result = {}
            
        if result and "error" not in result and result.get("tenant_id"):
            tenant = {
                "id": result.get("tenant_id"),
                "role": "tenant",
                "property_id": result.get("property_id"),
                "name": result.get("name"),
                "unit_id": result.get("unit_id"),
            }
    except Exception as e:
        # Not connected yet, DB hiccup, etc. -- fail closed to guest, never raise here.
        logger.error(f"identification_node: lookup_tenant failed for {user_id}: {e}")
        tenant = None

    if tenant is None:
        profile = {
            "status": "unknown",
            "role": "guest",
            "user_id": user_id,
            "property_id": None
        }
        logger.info(f"Identified User: Guest (unknown) — {user_id}")
    else:
        profile = {
            "status": "known",
            "role": tenant["role"],
            "user_id": tenant["id"],
            "property_id": tenant["property_id"],
            "name": tenant.get("name"),
            "unit_id": tenant.get("unit_id"),
        }
        logger.info(f"Identified User: Registered {tenant['role']} ({tenant['id']})")
    
    return {"user_profile": profile}

async def classify_and_extract_node(state: OrchestratorState) -> Dict[str, Any]:
    """
    Consolidated node that classifies intent, assesses urgency, and extracts entities
    in a SINGLE fast LLM call (<500ms) with robust JSON parsing and thinking-tag cleanup.

    Post-LLM safety rule: urgency='high' is ONLY allowed when genuine life-safety
    keywords are present. For everything else (broken locks, broken AC, etc.) the
    maintenance workflow's own priority_detection_node handles escalation via its
    hardcoded keyword net (English + Roman Urdu). This prevents the LLM from
    over-classifying normal maintenance into emergencies and bypassing ticket creation.
    """
    llm = get_llm()
    request = state["request"]

    # True life-safety keywords -- ONLY these justify urgency='high' at Layer 2.
    # Everything else should be medium/low and handled by the maintenance subgraph.
    # Life-safety keywords: shared English + Roman Urdu + Urdu list in app/constants.py.

    json_prompt = f"""You are a property management triage classifier. Analyze this tenant message:
"{request.raw_text}"

Return ONLY a valid JSON object with exact structure:
{{
  "intent": "maintenance" | "rent_renewal" | "rent_reminder" | "leasing" | "billing" | "faq" | "general",
  "urgency": "high" | "medium" | "low",
  "entities": {{"key": "value"}}
}}

Intent Rules:
- "maintenance": repairs, leaks, broken items, locks, AC, plumbing, paint, damage, electrical, appliances, internet/wifi, router, cable, anything not working or malfunctioning.
- "faq": questions about rules, hours, parking, policies, deposits, fees and late-fee rules, notice periods, contact numbers, building info.
- "rent_renewal": the tenant wants to renew, extend or end their current lease, or asks about renewal terms.
- "rent_reminder": the tenant replies about overdue/late rent or a rent reminder (e.g. "I will pay on Friday").
- "leasing": finding properties, lease terms, availability.
- "billing": the tenant's OWN payments, receipts and balance ("how much do I owe?", "I paid").
- "general": ONLY simple greetings with NO issue or request (e.g. "hi", "hello", "good morning"), introducing oneself with name or unit number, "thank you", or unrelated chit-chat.

Entity Extraction Rules:
- Extract any mentioned user name (as "name") and unit or apartment number (as "unit") into "entities".
- Extract any physical issues, appliances, or rooms into "entities".

CRITICAL: If the tenant reports that ANYTHING is "not working", "broken", "issue", "problem", or malfunctioning (including wifi, internet, cable, appliances, lights, water, locks, doors), it MUST be classified as "maintenance", NEVER "general"!

Urgency Rules (be conservative -- default to medium for most issues):
- "high": ONLY for active danger: gas smell/leak, flooding, fire, smoke, carbon monoxide, burst pipe.
- "medium": broken locks, broken AC/heating, door issues, wifi/internet down, non-functional appliances, broken windows.
- "low": paint, minor cosmetic, routine questions, slow drains, minor repairs, light bulbs.

IMPORTANT: A broken lock or wifi issue is NOT an emergency -- it is medium or low urgency.
"""
    try:
        from app.utils.helper import robust_json_parse
        fb_res = await llm.ainvoke(json_prompt)
        raw = fb_res.content if hasattr(fb_res, "content") else str(fb_res)
        data = robust_json_parse(raw, ["intent", "urgency", "entities"])

        intent = data.get("intent", "general").lower()
        if intent not in ["maintenance", "rent_renewal", "rent_reminder", "leasing", "billing", "faq", "general"]:
            intent = "general"

        # Deterministic keyword safety net for maintenance:
        # If LLM classified as "general" (often because the message began with "Hi/Hello"),
        # but the message clearly contains physical maintenance / repair keywords or reports an issue, override to "maintenance".
        MAINTENANCE_KEYWORDS = [
            "lock", "locks", "door", "doors", "paint", "painting", "wall", "walls",
            "leak", "leaks", "leaking", "plumbing", "pipe", "pipes", "burst",
            "drain", "sink", "toilet", "tap", "faucet", "shower", "water",
            "ac", "air condition", "air conditioner", "hvac", "cooling", "heating", "heater",
            "broken", "fix", "repair", "repairs", "damage", "damaged", "renovate", "renovation",
            "electric", "electrical", "switch", "socket", "power", "fuse",
            "appliance", "stove", "fridge", "refrigerator", "oven", "dishwasher",
            "window", "windows", "glass", "roof", "ceiling", "floor", "flooring",
            "pest", "cockroach", "termite", "bugs", "infestation",
            "wifi", "wi-fi", "internet", "router", "cable", "modem", "network", "broadband",
            "not working", "not working properly", "not work", "doesn't work", "does not work", "stopped working",
            "problem", "problems", "issue", "issues", "fault", "faulty", "trouble", "malfunction",
            "bulb", "light", "lights", "fan", "geyser", "elevator", "lift",
            "khrab", "kharab", "toota", "tot gaya", "paani", "bijli", "marammat", "masla"
        ]
        raw_lower = (request.raw_text or "").lower()
        if intent == "general" and any(kw in raw_lower for kw in MAINTENANCE_KEYWORDS):
            logger.info(f"classify_and_extract_node: Overriding intent from 'general' -> 'maintenance' based on keyword match in: {request.raw_text[:60]!r}")
            intent = "maintenance"

        rent_intent = keyword_rent_intent(raw_lower)
        if rent_intent and intent in ("general", "leasing", "billing", "faq"):
            logger.info(f"classify_and_extract_node: Overriding intent {intent!r} -> {rent_intent!r} (keyword match)")
            intent = rent_intent

        # P6-11: a question about a rule, fee or notice period is answered from the
        # policy documents, not by the rent or renewal workflow; an information
        # question the classifier called "general" goes to the FAQ, not the greeting.
        if intent in ("rent_reminder", "rent_renewal", "billing") and is_policy_question(raw_lower):
            logger.info(f"classify_and_extract_node: {intent!r} -> 'faq' (policy question)")
            intent = "faq"
        elif intent == "general" and is_info_question(raw_lower):
            logger.info("classify_and_extract_node: 'general' -> 'faq' (information question)")
            intent = "faq"

        # Canonical labels: low | medium | high | emergency (app/constants.py)
        urgency = normalize_urgency(data.get("urgency"), default=URGENCY_LOW)
        has_life_safety = is_emergency_text(raw_lower)

        if has_life_safety:
            # Deterministic: a life-safety keyword always means "emergency",
            # whatever the LLM said (same rule as maintenance priority_detection_node),
            # and emergencies are always handled by the maintenance workflow.
            urgency = URGENCY_EMERGENCY
            if intent != "maintenance":
                intent = "maintenance"
        elif urgency in (URGENCY_HIGH, URGENCY_EMERGENCY):
            # Post-LLM safety downgrade: no life-safety keyword -> at most medium.
            logger.info(f"classify_and_extract_node: Downgrading urgency {urgency}->medium (no life-safety keywords in: {request.raw_text[:60]!r})")
            urgency = URGENCY_MEDIUM

        entities = data.get("entities", {})
        if not isinstance(entities, dict):
            entities = {}

        # ── Secondary Identification for Unregistered / Guest Users ─────────
        profile_update = None
        current_profile = state.get("user_profile") or {}
        if current_profile.get("status") != "known":
            name_cand = entities.get("name") or entities.get("tenant_name")
            unit_cand = entities.get("unit") or entities.get("unit_id")

            # Fallback regex extraction if LLM missed them
            import re
            raw_text = request.raw_text or ""
            if not name_cand:
                name_m = re.search(r'(?:my\s+name\s+is|i\s+am|i\'m|name\s*[:=]|may\s+name\s+is)\s+([A-Za-z]+(?:\s+[A-Za-z]+)+)', raw_text, re.IGNORECASE)
                if name_m:
                    name_cand = name_m.group(1).strip()
            if not unit_cand:
                unit_m = re.search(r'\b(?:unit|apt|apartment|flat|house|u)[\s.\-#]+(\w+)\b', raw_text, re.IGNORECASE)
                if unit_m:
                    unit_cand = unit_m.group(1).strip()

            resolved = None
            if name_cand:
                try:
                    res_json = await mcp_client.call_tool("lookup_tenant_by_name", {"name": name_cand})
                    if res_json:
                        res = json.loads(res_json) if isinstance(res_json, str) else res_json
                        if res and "error" not in res and res.get("tenant_id"):
                            resolved = res
                except Exception as e:
                    logger.warning(f"classify_and_extract_node: name lookup failed: {e}")

            if not resolved and unit_cand:
                try:
                    res_json = await mcp_client.call_tool("lookup_tenant_by_unit", {"unit_id": unit_cand})
                    if res_json:
                        res = json.loads(res_json) if isinstance(res_json, str) else res_json
                        if res and "error" not in res and res.get("tenant_id"):
                            resolved = res
                except Exception as e:
                    logger.warning(f"classify_and_extract_node: unit lookup failed: {e}")

            if resolved:
                profile_update = {
                    "status": "known",
                    "role": "tenant",
                    "user_id": resolved.get("tenant_id"),
                    "property_id": resolved.get("property_id"),
                    "name": resolved.get("name"),
                    "unit_id": resolved.get("unit_id"),
                }
                logger.info(f"classify_and_extract_node: Resolved unregistered user via self-id -> {resolved.get('name')} ({resolved.get('tenant_id')}) in unit {resolved.get('unit_id')}")

        logger.info(f"Classified: {intent} | Urgency: {urgency}")
        result_payload = {
            "intent": intent,
            "urgency": urgency,
            "entities": entities,
            "error": None
        }
        if profile_update:
            result_payload["user_profile"] = profile_update
        return result_payload

    except Exception as e:
        logger.warning(f"Classification JSON parsing failed: {e}")
        # LLM unavailable (bad key, rate limit, timeout, bad JSON): keyword-only
        # triage. Emergencies must still be caught -- never fall back to
        # "general" for a gas leak.
        raw_lower = (request.raw_text or "").lower()
        intent = "general"
        urgency = URGENCY_MEDIUM
        if is_emergency_text(raw_lower):
            intent, urgency = "maintenance", URGENCY_EMERGENCY
        elif keyword_rent_intent(raw_lower):
            intent = keyword_rent_intent(raw_lower)
        elif any(w in raw_lower for w in FALLBACK_MAINTENANCE_KEYWORDS):
            intent = "maintenance"
        elif any(w in raw_lower for w in ["policy", "rule", "hours", "pet", "parking", "deposit", "pay", "payment"]):
            intent = "faq"
        elif any(w in raw_lower for w in ["rent", "lease", "rate"]):
            intent = "leasing"
        return {
            "intent": intent,
            "urgency": urgency,
            "entities": {},
            "error": None
        }

async def rules_engine_node(state: OrchestratorState) -> Dict[str, Any]:
    """
    Applies business rules to determine the final action based on intent and urgency.
    Routes maintenance, FAQ, and rent renewal directly to their respective Layer 3 subgraphs.

    KEY DESIGN RULE: Maintenance ALWAYS routes to the maintenance workflow, regardless
    of urgency. The urgency field is passed through so the maintenance subgraph's own
    priority_detection_node can apply its hardcoded emergency keyword net and escalation
    logic. This ensures:
      - Tickets are ALWAYS created and saved to the database
      - The UI is ALWAYS updated
      - True emergencies (gas/fire/flood) are handled by escalation_node inside the subgraph
      - The old urgency=high bypass that skipped ticket creation is removed
    """
    intent = state.get("intent", "general")
    urgency = state.get("urgency", "medium")
    classification_failed = state.get("error") == "classification_failed"

    action_taken = "need_more_info"
    response_msg = "Your request has been received."

    raw_text = state["request"].raw_text or ""
    if classification_failed:
        action_taken = "needs_human_review"
        response_msg = "I had a little trouble understanding that. Let me connect you with a team member."
    elif wants_human(raw_text) and not (intent == "maintenance" and urgency == "emergency"):
        # Explicit hand-off: the tenant asked for a person (emergencies still go to maintenance).
        action_taken = "human_escalation"
        response_msg = ("Of course. I've asked a member of our property team to contact you directly. "
                        "If anything is urgent or unsafe, please tell me now.")
    elif (wants_ticket_status(raw_text) or wants_overall_status(raw_text)) and not (intent == "maintenance" and urgency == "emergency"):
        # "Any update on my request?" -- look up existing tickets instead of a new intake.
        # "What's the status of my requests?" (P6-7) -- tickets, rent and renewal in one reply.
        if (state.get("user_profile") or {}).get("status") == "known":
            action_taken = "routed_to_ticket_status"
            response_msg = "Let me check on your maintenance request."
        else:
            action_taken = "needs_human_review"
            response_msg = "unknown_user_self_id"  # fallback asks them to identify first
    elif intent == "maintenance":
        # ALWAYS route maintenance to the maintenance workflow -- urgency is irrelevant here.
        action_taken = "routed_to_maintenance_workflow"
        response_msg = "I have logged your maintenance request. The maintenance team will be notified."
    elif intent == "billing":
        # P5-5: balances, payments and receipts come from the rent ledger.
        action_taken = "routed_to_rent_reminder_workflow"
        response_msg = "Let me check your rent account."
    elif intent == "faq":
        action_taken = "routed_to_faq_workflow"
        response_msg = "Let me find that information for you."
    elif intent in ("rent_renewal", "lease_renewal"):
        action_taken = "routed_to_rent_renewal_workflow"
        response_msg = "I will connect you with our rent renewal department."
    elif intent in ("rent_reminder", "rent_overdue"):
        action_taken = "routed_to_rent_reminder_workflow"
        response_msg = "Let me check your rent status."
    elif intent == "leasing":
        action_taken = "routed_to_faq_workflow"
        response_msg = "Let me look into that for you."
    else:
        # General inquiry -- check if user is identified or unknown
        user_profile = state.get("user_profile") or {}
        if user_profile.get("status") == "unknown":
            # Unknown user -- route to fallback which will ask them to self-identify
            action_taken = "needs_human_review"
            response_msg = "unknown_user_self_id"  # fallback_node will override this
        else:
            name = user_profile.get("name") or "there"
            unit = user_profile.get("unit_id") or ""
            unit_str = f" for unit {unit}" if unit else ""
            action_taken = "general_inquiry"
            response_msg = f"Hello {name}! I have verified your details{unit_str}. How can I assist you today with a maintenance request, rent inquiry, or lease question?"

    # If the user sent empty text, override
    if not state["request"].raw_text.strip():
        action_taken = "needs_more_info"
        response_msg = "I didn't catch that. Could you please provide more details?"

    final_response = UnifiedResponse(
        intent=intent,
        urgency=urgency,
        extracted_entities=state.get("entities", {}),
        action_taken=action_taken,
        response_message=response_msg
    )

    # If the user sent empty text, override
    if not state["request"].raw_text.strip():
        action_taken = "needs_more_info"
        response_msg = "I didn't catch that. Could you please provide more details?"

    final_response = UnifiedResponse(
        intent=intent,
        urgency=urgency,
        extracted_entities=state.get("entities", {}),
        action_taken=action_taken,
        response_message=response_msg
    )
    
    logger.info(f"Rules Engine Decision: {action_taken}")
    return {"response": final_response}


