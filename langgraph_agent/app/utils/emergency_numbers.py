"""Emergency phone number for a property's country.

Never hard-code one country's number in a tenant reply: a tenant in the US
told to dial 1122 gets nobody. Unknown or missing country -> no number, the
reply says "call your local emergency services" instead.
"""
from typing import Optional

# ISO 3166-1 alpha-2 -> general emergency number
EMERGENCY_NUMBERS = {
    "PK": "1122",   # Rescue 1122
    "US": "911",
    "CA": "911",
    "MX": "911",
    "GB": "999",
    "IE": "112",
    "AE": "999",
    "SA": "911",
    "QA": "999",
    "IN": "112",
    "AU": "000",
    "NZ": "111",
}
# EU member states and others on 112
for _c in ("AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IT",
           "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "NO", "CH", "TR"):
    EMERGENCY_NUMBERS.setdefault(_c, "112")

_ALIASES = {
    "UK": "GB", "ENGLAND": "GB", "SCOTLAND": "GB", "WALES": "GB", "UNITED KINGDOM": "GB",
    "GREAT BRITAIN": "GB", "BRITAIN": "GB",
    "USA": "US", "UNITED STATES": "US", "UNITED STATES OF AMERICA": "US", "AMERICA": "US",
    "PAKISTAN": "PK", "CANADA": "CA", "INDIA": "IN", "UAE": "AE", "UNITED ARAB EMIRATES": "AE",
    "AUSTRALIA": "AU", "IRELAND": "IE", "SAUDI ARABIA": "SA", "KSA": "SA",
}


def normalize_country(country: Optional[str]) -> Optional[str]:
    if not country or not str(country).strip():
        return None
    key = str(country).strip().upper().replace(".", "")
    key = _ALIASES.get(key, key)
    return key if len(key) == 2 else None


def emergency_number_for(country: Optional[str]) -> Optional[str]:
    code = normalize_country(country)
    return EMERGENCY_NUMBERS.get(code) if code else None


def emergency_safety_line(country: Optional[str]) -> str:
    number = emergency_number_for(country)
    if number:
        return f"If anyone is in danger, leave the area now and call emergency services on {number}."
    return "If anyone is in danger, leave the area now and call your local emergency services."
