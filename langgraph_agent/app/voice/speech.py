"""
Turns a chat reply into something that sounds right when spoken (VAPI voice).

The pipeline writes for WhatsApp: markdown, bullet lists, "(Source: …)",
ticket ids like #TKT-0aa03f0f, "$3,150/month", ISO dates. Read aloud those
are long or garbled. to_speech() keeps the meaning and every fact the caller
needs, and changes only how it is said:

- markdown, emojis and link syntax removed;
- lists become sentences; more than MAX_LIST_ITEMS items -> the first ones + "and N more";
- "(Source: SAMPLE Pet Policy, 2. Pet fees)" -> "That's from our pet policy.";
- "#TKT-0aa03f0f" -> "ending in 3 F 0 F"; phone numbers read digit by digit;
- money: "PKR 42,000" -> "42,000 rupees", "$1,950/month" -> "1,950 dollars a month";
- ISO dates -> "12 December 2026".
"""
from __future__ import annotations

import re
from datetime import date
from typing import List

MAX_LIST_ITEMS = 3

_CURRENCY_WORDS = {"PKR": "rupees", "RS": "rupees", "USD": "dollars", "GBP": "pounds", "EUR": "euros",
                   "AED": "dirhams", "SAR": "riyals", "INR": "rupees", "CAD": "Canadian dollars"}
_SYMBOLS = {"$": "dollars", "£": "pounds", "€": "euros"}
_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
           "October", "November", "December"]

_EMOJI_RE = re.compile("[\U0001F000-\U0001FAFF☀-➿️‍]")
_SOURCE_RE = re.compile(r"\s*\((?:Sources?):\s*([^)]*)\)", re.IGNORECASE)
_LINK_RE = re.compile(r"\[([^\]]+)\]\((?:[^)]+)\)")
_TICKET_RE = re.compile(r"#?\b(?:TKT|tkt)-([0-9A-Za-z]+)\b")   # real ids are hex (TKT-0aa03f0f)
_ISO_DATE_RE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
_US_PHONE_RE = re.compile(r"\(\d{3}\)\s*\d{3}-\d{4}")
_INTL_PHONE_RE = re.compile(r"(?<![\w,.])\+\d[\d ]{7,16}\d\b")
_AMOUNT = r"(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)"
_MONEY_CODE_RE = re.compile(r"\b(PKR|Rs\.?|USD|GBP|EUR|AED|SAR|INR|CAD)\s?" + _AMOUNT, re.IGNORECASE)
_MONEY_SYMBOL_RE = re.compile(r"([$£€])\s?" + _AMOUNT)
# Chat phrasing that is wrong on a call ("reply to you here" means this chat).
_VOICE_PHRASES = [
    (re.compile(r"\bsomeone will reply to you here\b", re.I), "someone will get back to you"),
    (re.compile(r"\bIf you have any questions, just reply here\.", re.I), "If you have any questions, just ask."),
    (re.compile(r"\breply to this message\b", re.I), "let us know"),
    (re.compile(r"\bin this chat\b", re.I), "on this call"),
]
_LIST_LINE_RE = re.compile(r"^\s*(?:[-*•▪]|\d+[.)])\s+")


def _spell(chars: str) -> str:
    return " ".join(ch.upper() if ch.isalpha() else ch for ch in chars if ch.isalnum())


def _digits(text: str) -> str:
    groups = re.findall(r"\d+", text)
    return ", ".join(" ".join(g) for g in groups)


def _money_amount(amount: str) -> str:
    return amount[:-3] if amount.endswith(".00") else amount


def _source_phrase(raw: str) -> str:
    first = raw.split(";")[0].split(",")[0].strip()
    first = re.sub(r"^SAMPLE\s+", "", first, flags=re.IGNORECASE).strip()
    if not first:
        return ""
    words = [w if (w.isupper() and len(w) > 1) else w.lower() for w in first.split()]
    return f" That's from our {' '.join(words)}."


def _iso_date(m: re.Match) -> str:
    try:
        d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return m.group(0)
    return f"{d.day} {_MONTHS[d.month - 1]} {d.year}"


def _sentence(item: str) -> str:
    item = item.strip().rstrip(";,")
    if item:
        item = item[0].upper() + item[1:]
    if item and item[-1] not in ".!?":
        item += "."
    return item


def _flatten_lists(text: str) -> str:
    """Turns runs of list lines into sentences, keeping at most MAX_LIST_ITEMS."""
    out: List[str] = []
    items: List[str] = []

    def flush():
        if not items:
            return
        kept = [_sentence(i) for i in items[:MAX_LIST_ITEMS]]
        if len(items) > MAX_LIST_ITEMS:
            kept.append(f"And {len(items) - MAX_LIST_ITEMS} more.")
        out.append(" ".join(kept))
        items.clear()

    for line in text.splitlines():
        if _LIST_LINE_RE.match(line):
            items.append(_LIST_LINE_RE.sub("", line))
        else:
            flush()
            if line.strip():
                # a heading line ("Here's where things stand, Test:") keeps its colon
                out.append(line.strip() if line.rstrip().endswith(":") else _sentence(line))
    flush()
    return " ".join(out)


def to_speech(text: str) -> str:
    """The reply as it should be spoken. Never raises; returns the input on any error."""
    if not text:
        return text
    try:
        s = _EMOJI_RE.sub("", text)
        sources = _SOURCE_RE.findall(s)
        s = _SOURCE_RE.sub("", s)
        s = _LINK_RE.sub(r"\1", s)
        s = re.sub(r"[*_`#>]+", "", s)
        s = _flatten_lists(s)
        for pattern, spoken in _VOICE_PHRASES:
            s = pattern.sub(spoken, s)
        s = re.sub(r":\s+(?=[A-Z])", ". ", s)          # "Here's where things stand: Maintenance" -> two sentences
        s = _TICKET_RE.sub(lambda m: f"ending in {_spell(m.group(1)[-4:])}", s)
        s = re.sub(r"\b([Tt])icket ending in", r"\1icket number ending in", s)
        s = _ISO_DATE_RE.sub(_iso_date, s)
        s = _US_PHONE_RE.sub(lambda m: _digits(m.group(0)), s)
        s = _INTL_PHONE_RE.sub(lambda m: "plus " + _digits(m.group(0)), s)
        s = _MONEY_CODE_RE.sub(lambda m: f"{_money_amount(m.group(2))} "
                                         f"{_CURRENCY_WORDS.get(m.group(1).upper().rstrip('.'), m.group(1))}", s)
        s = _MONEY_SYMBOL_RE.sub(lambda m: f"{_money_amount(m.group(2))} {_SYMBOLS[m.group(1)]}", s)
        s = re.sub(r"\s*/\s*month\b", " a month", s)
        s = re.sub(r"\bsq\.? ?ft\b", "square feet", s)
        s = re.sub(r"\s*–\s*|\s+-\s+", ", ", s)      # dashes used as pauses
        if sources:
            s = s.rstrip() + _source_phrase(sources[0])
        s = re.sub(r"\s+([.,!?])", r"\1", s)
        s = re.sub(r"\.{2,}", ".", s)
        s = re.sub(r"\s{2,}", " ", s).strip()
        return s
    except Exception:
        return text


_NO_SPLIT_AFTER = re.compile(r"\b(?:e\.g|i\.e|etc|Mr|Mrs|Ms|Dr|St|No|approx|vs)\.$", re.IGNORECASE)


def sentences(text: str) -> List[str]:
    """Splits spoken text into sentences, so the first can be streamed at once.
    Abbreviations ("e.g.", "Mr.", "No.") don't end a sentence."""
    out: List[str] = []
    for part in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9(])", text.strip()):
        if out and _NO_SPLIT_AFTER.search(out[-1]):
            out[-1] = f"{out[-1]} {part}"
        elif part:
            out.append(part)
    return out
