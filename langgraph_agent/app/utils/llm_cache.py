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
# Models that only accept the default temperature (reasoning models).
_NO_TEMPERATURE = ("gpt-6-luna", "gpt-5.6-luna", "o1", "o3", "o4")


def provider() -> str:
    """LLM_PROVIDER: groq (default, .env), openai (.env.test), openrouter (A/B tests)."""
    return (os.getenv("LLM_PROVIDER") or "groq").strip().lower()


def _openai_model(groq_model: str) -> str:
    """The Groq model a call site asks for picks the OpenAI tier: the small/fast one
    (gpt-oss-20b: voice layer, quick checks) -> OPENAI_MODEL_FAST, everything else
    (router, FAQ, maintenance extraction) -> OPENAI_MODEL."""
    fast = (groq_model or "").endswith("-20b")  # not "in": "gpt-oss-120b" contains "20b"
    default = os.getenv("OPENAI_MODEL") or "gpt-5.4-nano"
    return (os.getenv("OPENAI_MODEL_FAST") or default) if fast else default


def _provider_override(cls, kwargs):
    """Swaps the real ChatGroq for another OpenAI-compatible provider, keyed by LLM_PROVIDER.
    Test fakes (any class that isn't langchain_groq's ChatGroq) are never swapped."""
    name = provider()
    if name == "groq" or getattr(cls, "__name__", "") != "ChatGroq" or \
            not getattr(cls, "__module__", "").startswith("langchain_groq"):
        return cls, kwargs
    from langchain_openai import ChatOpenAI
    out = {k: v for k, v in kwargs.items() if k in ("temperature", "max_tokens")}
    if name == "openai":
        model = _openai_model(kwargs.get("model", ""))
        out.update(model=model, api_key=os.environ["OPENAI_API_KEY"], timeout=30, max_retries=2)
    elif name == "openrouter":
        model = os.getenv("OPENROUTER_MODEL") or "openai/gpt-oss-120b"
        out.update(model=model, base_url=OPENROUTER_BASE_URL, api_key=os.environ["OPENROUTER_API_KEY"], timeout=30)
    else:
        raise RuntimeError(f"Unknown LLM_PROVIDER {name!r} (use groq, openai or openrouter)")
    if model.startswith(_NO_TEMPERATURE):
        out.pop("temperature", None)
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
