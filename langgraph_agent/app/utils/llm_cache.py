"""P7-5: reuse LLM clients instead of building one per call.

Building a ChatGroq client creates a fresh SSL context (loads the CA bundle), which
blocks the event loop for about 1-1.6 s on Windows. During a voice call that froze
every other coroutine, so the "One moment." filler reached VAPI seconds late.
Clients are cached per (class, settings, API key), so a patched class in tests or a
changed key still gets a new client.
"""
import os
import threading
from typing import Any, Dict, Tuple

_clients: Dict[Tuple, Any] = {}
_lock = threading.Lock()


def cached_llm(cls, **kwargs):
    key = (cls, tuple(sorted(kwargs.items())), os.getenv("GROQ_API_KEY"))
    client = _clients.get(key)
    if client is None:
        with _lock:
            client = _clients.get(key)
            if client is None:
                client = cls(**kwargs)
                _clients[key] = client
    return client


def clear() -> None:
    with _lock:
        _clients.clear()
