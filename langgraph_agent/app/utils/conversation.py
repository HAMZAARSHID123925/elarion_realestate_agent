"""Conversation ids for the dashboard transcript (bug M6).

One deterministic id per (channel, contact). It used to be a 5-digit hash
("TF-12345"), so different people collided; it is now a 128-bit digest of the
channel and the normalized contact (phone in E.164, email lower-case).
"""
import hashlib

from app.utils.phone import normalize_contact


def conversation_id_for(channel: str, user_id: str) -> str:
    contact = normalize_contact(user_id) or str(user_id or "").strip().lower()
    digest = hashlib.sha256(f"{(channel or '').lower()}:{contact}".encode("utf-8")).hexdigest()
    return f"TF-{digest[:32]}"
