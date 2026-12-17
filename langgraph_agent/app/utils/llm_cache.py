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


OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"


def _provider_override(cls, kwargs):
    """A/B testing (off by default): LLM_PROVIDER=openrouter sends every ChatGroq call to
    OpenRouter (OpenAI-compatible) with OPENROUTER_MODEL, e.g. openai/gpt-5-mini or
    anthropic/claude-haiku-4.5. The key stays in .env.test (OPENROUTER_API_KEY)."""
    if os.getenv("LLM_PROVIDER", "groq").lower() != "openrouter" or getattr(cls, "__name__", "") != "ChatGroq":
        return cls, kwargs
    from langchain_openai import ChatOpenAI
    model = os.getenv("OPENROUTER_MODEL") or "openai/gpt-oss-120b"
    out = {k: v for k, v in kwargs.items() if k in ("temperature", "max_tokens")}
    out.update(model=model, base_url=OPENROUTER_BASE_URL, api_key=os.environ["OPENROUTER_API_KEY"], timeout=30)
    return ChatOpenAI, out


def cached_llm(cls, **kwargs):
    cls, kwargs = _provider_override(cls, kwargs)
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
