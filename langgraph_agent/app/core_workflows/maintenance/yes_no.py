"""
Yes / no answers for permission-to-enter and pets (M2).

A reply only fills one of these slots when it is a clear yes or no.
Anything else (a unit number, "maybe", "not sure", an unrelated sentence) is
"unclear": the question is asked again, at most MAX_REASKS times, and then
the slot is stored as "unconfirmed" so the request can still go ahead.
"""
import re
from typing import Optional

YES_NO_SLOTS = ("permission_to_enter", "pets_present")
MAX_REASKS = 2
UNCONFIRMED = "unconfirmed"

_UNSURE = r"\b(not sure|unsure|don'?t know|dont know|no idea|maybe|perhaps|not certain|let me check|i'?ll check|later)\b"

_NO = {
    "permission_to_enter": r"\b(no|nope|nah|never|cannot|can'?t|not allowed|don'?t|do not|refuse|only when i'?m (home|there|present)|wait for me|nahi|nahin)\b",
    "pets_present": r"\b(no|nope|nah|none|no pets?|zero|don'?t have|do not have|not any|nahi|nahin)\b",
}
_YES = {
    "permission_to_enter": r"\b(yes|yeah|yep|yup|sure|ok|okay|fine|allowed|permitted|granted|anytime|go ahead|you can(?!'?t|not)( enter)?|feel free|of course|ji|haan|han)\b",
    "pets_present": r"\b(yes|yeah|yep|yup|dogs?|cats?|puppy|kitten|parrots?|birds?|rabbits?|fish|hamsters?|i have (a |an |one |two )?\w+|we have|ji|haan|han)\b",
}

REASK_PROMPTS = {  # P11-2: warmer wording
    "permission_to_enter": ("Sorry, I didn't quite catch that. Is it OK for the technician to let themselves in "
                            "if you're not home? A yes or no is perfect."),
    "pets_present": "Sorry, I didn't quite catch that. Are there any pets at home? A yes or no is perfect.",
}


def classify_yes_no(slot: str, text: Optional[str]) -> Optional[str]:
    """'yes' | 'no' | None (unclear) for a reply to a yes/no slot question."""
    t = (text or "").strip().lower()
    if not t or slot not in YES_NO_SLOTS:
        return None
    if re.search(_UNSURE, t):
        return None
    no = re.search(_NO[slot], t)
    yes = re.search(_YES[slot], t)
    if no and not yes:
        return "no"
    if yes and not no:
        return "yes"
    if yes and no:
        # "no, you can't" -> no; "yes, but no dogs" -> pets yes. The first word decides.
        return "no" if no.start() < yes.start() else "yes"
    return None


def is_clear(value: Optional[str]) -> bool:
    return str(value or "").strip().lower() in ("yes", "no")
