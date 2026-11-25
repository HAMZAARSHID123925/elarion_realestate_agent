"""
Helpers to skip live (real LLM / real DB) tests cleanly when the environment
can't support them, instead of failing with 401s or connection errors.
"""
import functools
import os
import socket
from urllib.parse import urlparse


@functools.lru_cache(maxsize=1)
def groq_key_works() -> bool:
    key = os.getenv("GROQ_API_KEY")
    if not key:
        return False
    try:
        import httpx
        r = httpx.get("https://api.groq.com/openai/v1/models",
                      headers={"Authorization": f"Bearer {key}"}, timeout=10)
        return r.status_code == 200
    except Exception:
        return False


@functools.lru_cache(maxsize=1)
def database_reachable() -> bool:
    url = os.getenv("DATABASE_URL", "")
    parsed = urlparse(url)
    if not parsed.hostname:
        return False
    try:
        socket.create_connection((parsed.hostname, parsed.port or 5432), timeout=3).close()
        return True
    except OSError:
        return False


LIVE_REASON = "needs a valid GROQ_API_KEY (live LLM test)"
