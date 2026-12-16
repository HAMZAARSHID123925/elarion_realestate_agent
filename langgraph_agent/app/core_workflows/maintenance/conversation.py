"""P11-2: what the maintenance workflow says, so it sounds like a person.

- The first reply answers what the tenant said (a short, sorry-to-hear line),
  then asks one useful question for that kind of problem.
- Only the questions the workflow still needs; anything already known is skipped.
- At most one question per message here (the safety tip is not a question).
- The "how urgent is it?" form question is replaced by a question that fits the
  problem ("is it still leaking?"), and the answer sets the urgency.
- Wording varies between conversations, but is fixed within one (seeded by the
  conversation), so tests and transcripts are repeatable.
- Voice gets shorter lines.
"""
import hashlib
import re
from typing import Dict, List, Optional

from app.core_workflows.maintenance.replies import is_voice


def pick(options: List[str], seed: str) -> str:
    """The same choice for the same seed (one conversation), different across conversations."""
    if len(options) == 1:
        return options[0]
    h = int(hashlib.sha256((seed or "").encode()).hexdigest(), 16)
    return options[h % len(options)]


# --- the first line: show we understood ----------------------------------------

_ISSUES = [  # (pattern, how a person would name it)
    (r"\bleak|\bdrip|\bwater (?:is )?(?:coming|pouring|everywhere)", "the leak"),
    (r"\bclog|\bblock(?:ed|age)|\bwon'?t drain|not draining|\bdrain", "the blocked drain"),
    (r"\btoilet", "the toilet"),
    (r"\bno hot water|\bgeyser|\bwater heater|\bboiler", "the hot water"),
    (r"\b(?:ac|a/c|air ?con\w*|cooling)\b", "the AC"),
    (r"\bheat(?:er|ing)?\b|\bradiator|\bfurnace", "the heating"),
    (r"\b(?:power|electric\w*|socket|outlet|switch|breaker|fuse)\b", "the electrics"),
    (r"\blights?\b|\bbulb", "the lights"),
    (r"\block|\bkey|\bdoor", "the door"),
    (r"\bwindow", "the window"),
    (r"\bfridge|refrigerator|\boven|\bstove|\bdishwasher|washing machine|\bwasher|\bdryer|\bmicrowave", "the appliance"),
    (r"\bwi-?fi|internet|router|modem", "the internet"),
    (r"\bpest|cockroach|\brats?\b|\bmice\b|termite|\bbugs?\b|\bants?\b", "the pests"),
    (r"\bmould|\bmold|\bdamp", "the damp"),
]


def issue_name(text: str) -> Optional[str]:
    low = (text or "").lower()
    for pattern, name in _ISSUES:
        if re.search(pattern, low):
            return name
    return None


def acknowledge(text: str, seed: str, first_name: Optional[str] = None) -> str:
    issue = issue_name(text) or "that"
    n = f", {first_name}" if first_name else ""
    return pick([f"Oh no, sorry to hear about {issue}{n}.",
                 f"Sorry to hear about {issue}{n}.",
                 f"Thanks for letting me know{n}. Let's get {issue} sorted."], seed + ":ack")


# --- the useful question per kind of problem -----------------------------------

# category -> (question, safety tip or "", yes-means urgency, no-means urgency)
CHECKS: Dict[str, tuple] = {
    "leak": ("Is it still leaking right now?",
             "If it is, turning off the water valve under the sink (or the main water valve) will stop it until "
             "the technician gets there, and a towel or bucket helps in the meantime.",
             "high", "medium"),
    "plumbing": ("Is water coming out anywhere, or is it just not working properly?", "", "high", "medium"),
    "electrical": ("Is anything sparking, smoking or hot to the touch?",
                   "If it is, switch it off at the breaker and keep away from it.", "high", "medium"),
    "hvac": ("Has it stopped completely, or is it just weaker than usual?", "", "medium", "medium"),
    "security": ("Can you still lock your home securely for now?", "", "medium", "high"),
    "general": ("Is it getting worse, or is it stable for now?", "", "medium", "low"),
}


# Shorter safety tips for voice.
VOICE_TIPS = {
    "leak": "If it is, turn off the water valve under the sink.",
    "electrical": "If so, switch it off at the breaker.",
}


def check_kind(category: Optional[str], text: str) -> str:
    low = (text or "").lower()
    if re.search(r"\bleak|\bdrip|\bwater (?:is )?(?:coming|pouring)|\boverflow", low):
        return "leak"
    return category if category in CHECKS else "general"


_STILL = r"\b(yes|yeah|yep|still|ongoing|keeps?|getting worse|worse|sparking|smoking|hot|everywhere|a lot|badly|completely|stopped completely|can'?t lock|cannot lock|won'?t lock)\b"
_NOT = r"\b(no|nope|not anymore|stopped|it'?s fine|stable|just weaker|weaker|a little|slow|i can lock|can still lock|it locks)\b"


def urgency_from_check(kind: str, answer: str) -> str:
    """The urgency from the answer to CHECKS[kind]'s question."""
    question, _tip, yes_u, no_u = CHECKS.get(kind, CHECKS["general"])
    low = (answer or "").lower()
    if kind == "hvac":
        return "medium"
    if kind == "security":   # "yes I can lock it" is the calm answer here
        if re.search(r"\b(no|can'?t|cannot|won'?t|doesn'?t)\b", low):
            return "high"
        return "medium"
    if kind == "leak" and re.search(r"\b(stopped|not anymore|turned (it )?off|shut (it )?off|no longer)\b", low):
        return no_u
    still, calm = re.search(_STILL, low), re.search(_NOT, low)
    if still and (not calm or still.start() < calm.start()):
        return yes_u
    return no_u


_URGENT_WORDS = r"\b(urgent|emergency|asap|immediately|right now|flood\w*|no rush|not urgent|whenever|no hurry)\b"
_HVAC_ANSWER = r"\b(stopped|completely|not working|dead|won'?t (turn|switch) on|weaker|weak|barely|a bit|works?)\b"


def answers_check(kind: str, answer: str) -> bool:
    """P11-15: does the reply actually answer CHECKS[kind]'s question? "okay i need a
    technician, can you confirm it?" does not answer "is it still leaking?"."""
    low = (answer or "").lower()
    if re.search(_URGENT_WORDS, low):
        return True
    if kind == "hvac":
        return bool(re.search(_HVAC_ANSWER, low) or re.search(r"^\s*(yes|yeah|yep|no|nope)\b", low))
    if kind == "security":
        return bool(re.search(r"\b(lock|locks|locked|secure|can'?t|cannot|won'?t)\b", low)
                    or re.search(r"^\s*(yes|yeah|yep|no|nope)\b", low))
    if kind == "leak" and re.search(r"\b(stopped|not anymore|turned (it )?off|shut (it )?off|no longer)\b", low):
        return True
    return bool(re.search(_STILL, low) or re.search(_NOT, low))


def recheck_line(kind: str) -> str:
    """The skipped key question, asked again briefly."""
    question = CHECKS.get(kind, CHECKS["general"])[0]
    return "Quick check first: " + question[0].lower() + question[1:]


# P11-14: a direct request ("I need a technician", "can you confirm it?") is
# answered before the next question.
DIRECT_REQUEST_RE = re.compile(
    r"\b(?:need|want|get|send|book|arrange|confirm|schedule)\b[\w\s,']{0,30}?\b(?:technician|tech|plumber|electrician|"
    r"someone|somebody|repair\w*|handyman|engineer|fix\w*|visit|it)\b"
    r"|\bcan (?:you|u) (?:confirm|book|send|arrange|fix|schedule|get)\b|\bplease (?:fix|send|repair|book|come)\b", re.I)
TRADES = {"plumbing": "plumber", "leak": "plumber", "electrical": "electrician", "hvac": "technician",
          "security": "locksmith", "general": "technician"}


def direct_request(text: str) -> bool:
    return bool(DIRECT_REQUEST_RE.search(text or ""))


def request_ack(state: dict) -> str:
    kind = check_kind(state.get("issue_category"), _first_tenant_text(state))
    trade = TRADES.get(kind) or TRADES.get(state.get("issue_category") or "", "technician")
    return f"Yes, I'll put in a request for a {trade}."


def lower_first(text: str) -> str:
    return text[:1].lower() + text[1:] if text else text


# P11-16: where in the home, and since when.
_ROOMS = [(r"\bkitchen", "kitchen"), (r"\b(?:bath ?room|washroom|wash room|restroom|shower room|ensuite|en-suite)\b", "bathroom"),
          (r"\b(?:master )?bed ?room\b", "bedroom"), (r"\b(?:living ?room|lounge|drawing ?room|sitting room|tv lounge)\b", "living room"),
          (r"\bdining\b", "dining room"), (r"\b(?:balcony|terrace)\b", "balcony"), (r"\b(?:hall ?way|corridor|entrance|hall)\b", "hallway"),
          (r"\b(?:laundry|utility room)\b", "laundry room"), (r"\bgarage\b", "garage"), (r"\b(?:roof|rooftop)\b", "roof"),
          (r"\bbasement\b", "basement"), (r"\bstair", "stairs"), (r"\bstudy\b", "study"), (r"\bgarden|\byard\b", "garden")]
_SINCE_RE = re.compile(
    r"\b(?:since\s+[\w ]{2,20}?|for\s+(?:a|an|one|two|three|few|a few|several|\d+)\s+(?:minutes?|hours?|days?|weeks?|months?)"
    r"|(?:a|an|one|two|three|few|a few|several|\d+)\s+(?:minutes?|hours?|days?|weeks?|months?)\s+(?:ago|now)"
    r"|today|yesterday|tonight|this (?:morning|afternoon|evening|week)|last (?:night|week|month|\w+day)|just now|just started"
    r"|an hour ago|this week|(?:on )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|a while|ages|long time"
    r"|couple of (?:days|weeks|hours))\b", re.I)
_DONT_KNOW = re.compile(r"\b(?:don'?t know|not sure|no idea|dunno|can'?t say)\b", re.I)


def room_in(text: str) -> Optional[str]:
    low = (text or "").lower()
    for pattern, name in _ROOMS:
        if re.search(pattern, low):
            return name
    return None


def since_in(text: str) -> Optional[str]:
    m = _SINCE_RE.search(text or "")
    return m.group(0).strip().lower() if m else None


def bare_reply(text: str) -> bool:
    """'yes', 'ok', 'sure whatever': no place or time in it."""
    return bool(re.fullmatch(r"\s*(?:yes|yeah|yep|yup|no|nope|ok(?:ay)?|k|sure|fine|alright|whatever|sure whatever|thanks|"
                             r"thank you|hmm+|idk)[\s.!,]*", (text or "").lower()))


def dont_know(text: str) -> bool:
    return bool(_DONT_KNOW.search(text or ""))


# --- one question at a time, in a natural voice ---------------------------------

def question_for(slot: str, state: dict, seed: str, first: bool, plain: bool = False) -> str:
    """The message asking for `slot`; the first reply of a request starts with an acknowledgement.
    plain=True: just the question (no acknowledgement, no "Thanks." lead-in), for combining."""
    voice = is_voice(state.get("channel"))
    text = _first_tenant_text(state)
    name = _first_name(state.get("tenant_identity"))
    lead = acknowledge(text, seed, name) + " " if first and not plain else ""

    if slot == "issue_category":
        q = ("What kind of problem is it: plumbing, electrical, heating or AC, an appliance, or something else?"
             if not voice else "What kind of problem is it? Plumbing, electrical, heating, or something else?")
    elif slot == "issue_description":
        q = pick(["Could you tell me a bit more about what's happening?",
                  "What exactly is going on? A sentence or two is plenty."], seed + ":desc")
    elif slot == "urgency":
        kind = check_kind(state.get("issue_category"), text)
        question, tip, _y, _n = CHECKS[kind]
        if voice:
            tip = VOICE_TIPS.get(kind, "")
        q = f"{question} {tip}".strip()
    elif slot == "issue_location":
        where = "Where in your home is it: kitchen, bathroom, somewhere else?" if not voice else "Which room is it in?"
        if not plain and not state.get("issue_since"):
            q = (pick(["Where in your home is it (kitchen, bathroom, ...), and when did it start?",
                       "Which room is it in, and since when has it been happening?"], seed + ":where")
                 if not voice else "Which room is it in, and when did it start?")
        else:
            q = where
        if not first and not plain:
            q = pick(["Thanks. ", "Got it. ", "Okay. "], seed + ":thanks0") + q
    elif slot == "issue_since":
        q = "And when did it start?" if not voice else "When did it start?"
    elif slot == "permission_to_enter":
        q = pick(["Is it OK for the technician to let themselves in if you're not home?",
                  "If you're out when the technician comes, is it OK for them to let themselves in?"],
                 seed + ":perm")
        if not first and not plain:
            q = pick(["Thanks. ", "Got it. ", "Okay, thanks. "], seed + ":thanks1") + q
    elif slot == "pets_present":
        q = pick(["Last thing: are there any pets at home the technician should know about?",
                  "And are there any pets at home we should tell the technician about?"], seed + ":pets")
        if not first and not plain:
            q = pick(["Thanks. ", "Perfect. ", "Great. "], seed + ":thanks2") + q
    elif slot == "tenant_identity":
        q = "Could you tell me your full name, so I can log this for you?"
    elif slot == "property_unit":
        q = "Which unit is this in?"
    else:
        q = f"Could you tell me the {slot.replace('_', ' ')}?"
    return (lead + q).strip()


REASKS = {
    "permission_to_enter": ("Sorry, I didn't quite catch that. Is it OK for the technician to let themselves in "
                            "if you're not home? A yes or no is perfect."),
    "pets_present": "Sorry, I didn't quite catch that. Are there any pets at home? A yes or no is perfect.",
}


def _first_tenant_text(state: dict) -> str:
    for m in state.get("messages") or []:
        if getattr(m, "type", None) == "human":
            return m.content or ""
    return state.get("issue_description") or ""


def _first_name(name: Optional[str]) -> Optional[str]:
    words = re.findall(r"[A-Za-z]+(?:['-][A-Za-z]+)*", re.sub(r"\(.*?\)", " ", name or ""))
    return words[0].capitalize() if words else None


def is_first_reply(state: dict) -> bool:
    """True before the workflow has asked anything in this request."""
    return not state.get("last_asked_slot") and sum(
        1 for m in state.get("messages") or [] if getattr(m, "type", None) == "human") <= 1
