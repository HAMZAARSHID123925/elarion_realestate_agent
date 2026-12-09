"""
One shared helper for phone numbers and tenant contacts (bug C2).

Every channel sends numbers differently:
  - WhatsApp Cloud API `from`:  "923710151072"   (no "+")
  - VAPI `customer.number`:     "+923710151072"
  - People / forms:             "0371 0151072", "+92 371-0151072", "0092..."

Everything is stored and looked up in E.164 ("+923710151072"). Use
normalize_contact() on every lookup and on every insert/update of a contact.
"""
import os
import re
from typing import Optional

# Country code used for national numbers that start with a single "0".
DEFAULT_COUNTRY_CODE = os.getenv("DEFAULT_PHONE_COUNTRY_CODE", "92")

_SEPARATORS = re.compile(r"[\s\-.()/]")
_E164_DIGITS = re.compile(r"^\d{8,15}$")


def normalize_phone(raw: Optional[str], default_country_code: Optional[str] = None) -> Optional[str]:
    """Returns the number in E.164 ("+923710151072"), or None if it isn't a phone number."""
    if raw is None:
        return None
    text = _SEPARATORS.sub("", str(raw).strip())
    if not text:
        return None
    if text.lower().startswith(("whatsapp:", "tel:")):
        text = text.split(":", 1)[1]

    cc = (default_country_code or DEFAULT_COUNTRY_CODE).lstrip("+")
    if text.startswith("+"):
        digits = text[1:]
    elif text.startswith("00"):
        digits = text[2:]
    elif text.startswith("0"):
        digits = cc + text[1:]
    else:
        digits = text  # WhatsApp style: full international number without "+"

    if not _E164_DIGITS.match(digits):
        return None
    return "+" + digits


def normalize_email(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    text = str(raw).strip().lower()
    if text.startswith("mailto:"):
        text = text[len("mailto:"):]
    return text or None


def is_email(raw: Optional[str]) -> bool:
    return raw is not None and "@" in str(raw)


def normalize_contact(raw: Optional[str]) -> Optional[str]:
    """Email -> lower-case; phone -> E.164; anything else (e.g. a VAPI call id) -> stripped text."""
    if raw is None:
        return None
    if is_email(raw):
        return normalize_email(raw)
    phone = normalize_phone(raw)
    if phone:
        return phone
    text = str(raw).strip()
    return text or None
