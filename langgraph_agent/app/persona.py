"""P11-3: the assistant's persona per company -- "Ava from Maple Ridge Properties".

companies.assistant_name / assistant_tone (migration 019), edited by an admin on
the dashboard's Settings page. Used for the greeting and by the voice layer
(app/voice_layer.py) for its tone. Read through a short cache; any error (or a
database without migration 019) gives the neutral default, never a failure.
"""
import logging
import re
import time
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

TONES = {
    "warm": "warm and caring, like a helpful neighbour who works in the office",
    "professional": "polite and professional, clear and to the point",
    "friendly": "friendly and upbeat, relaxed but respectful",
    "calm": "calm and reassuring, unhurried and steady",
}
DEFAULT_TONE = "warm"
NAME_RE = re.compile(r"^[A-Za-z][A-Za-z .'-]{0,29}$")
CACHE_SECONDS = 300

_cache: Dict[str, tuple] = {}


def clean_name(name: Optional[str]) -> Optional[str]:
    """A valid assistant name, or None (empty clears it). Raises ValueError for anything else."""
    name = (name or "").strip()
    if not name:
        return None
    if not NAME_RE.match(name):
        raise ValueError("The assistant's name can only use letters, spaces, dots, hyphens and apostrophes "
                         "(at most 30 characters).")
    return name


def clean_tone(tone: Optional[str]) -> str:
    tone = (tone or DEFAULT_TONE).strip().lower()
    if tone not in TONES:
        raise ValueError(f"Tone must be one of: {', '.join(TONES)}.")
    return tone


def default_persona(company_name: Optional[str] = None) -> Dict[str, Any]:
    return {"assistant_name": None, "assistant_tone": DEFAULT_TONE, "company_name": company_name}


async def _load(company_id: str) -> Dict[str, Any]:
    import psycopg
    from psycopg.rows import dict_row
    from app.core_workflows.rent_reminder import ledger
    async with await psycopg.AsyncConnection.connect(ledger._url(), row_factory=dict_row) as conn:
        try:
            row = await (await conn.execute(
                "SELECT name, assistant_name, assistant_tone FROM companies WHERE company_id = %s",
                (company_id,))).fetchone()
        except psycopg.errors.UndefinedColumn:   # migration 019 not applied yet
            await conn.rollback()
            row = await (await conn.execute("SELECT name FROM companies WHERE company_id = %s",
                                            (company_id,))).fetchone()
    if not row:
        return default_persona()
    tone = row.get("assistant_tone") if row.get("assistant_tone") in TONES else DEFAULT_TONE
    return {"assistant_name": row.get("assistant_name"), "assistant_tone": tone, "company_name": row.get("name")}


async def get_persona(company_id: Optional[str]) -> Dict[str, Any]:
    if not company_id:
        return default_persona()
    hit = _cache.get(company_id)
    if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
        return hit[1]
    try:
        persona = await _load(company_id)
    except Exception as e:
        logger.warning("persona for %s unavailable: %s", company_id, e)
        return default_persona()
    _cache[company_id] = (time.monotonic(), persona)
    return persona


async def persona_for(profile: Optional[Dict[str, Any]], channel_metadata: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """The persona of the sender's company (a tenant's own; a guest's: the channel's or the default)."""
    try:
        from app.knowledge import store
        company_id = await store.resolve_company(profile, channel_metadata)
    except Exception as e:
        logger.warning("company for the persona unavailable: %s", e)
        return default_persona()
    return await get_persona(company_id)


def forget(company_id: Optional[str] = None) -> None:
    if company_id:
        _cache.pop(company_id, None)
    else:
        _cache.clear()


def introduce(persona: Dict[str, Any]) -> str:
    """'It's Ava from Maple Ridge Properties.' / 'This is Maple Ridge Properties.' / ''."""
    name, company = persona.get("assistant_name"), persona.get("company_name")
    if name and company:
        return f"It's {name} from {company}."
    if name:
        return f"It's {name} here."
    if company:
        return f"This is {company}."
    return ""


def greeting(persona: Dict[str, Any], first_name: Optional[str] = None, voice: bool = False) -> str:
    """The greeting for a "hi": by first name for a tenant, with the persona's introduction."""
    hi = f"Hi {first_name}!" if first_name else "Hi, thanks for getting in touch!"
    intro = introduce(persona)
    if first_name:
        ask = "How can I help today?"
    elif voice:
        ask = "How can I help?"
    else:
        ask = ("How can I help? I can answer questions about our homes and policies, and if you're one of our "
               "tenants I can help with repairs, rent or your lease.")
    return " ".join(p for p in (hi, intro, ask) if p)
