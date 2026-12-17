"""LLM_PROVIDER: groq (default; main .env) | openai (.env.test) | openrouter (A/B).
No network: only which client class and settings are built."""
import pytest

from app.utils import llm_cache


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    llm_cache.clear()
    for k in ("LLM_PROVIDER", "OPENAI_MODEL", "OPENAI_MODEL_FAST"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-not-real")
    monkeypatch.setenv("GROQ_API_KEY", "gsk-test-not-real")
    yield
    llm_cache.clear()


def _groq():
    from langchain_groq import ChatGroq
    return ChatGroq


def test_groq_is_the_default():
    client = llm_cache.cached_llm(_groq(), model="openai/gpt-oss-120b", temperature=0, max_tokens=600)
    assert type(client).__name__ == "ChatGroq"


def test_openai_picks_the_main_and_fast_models(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_MODEL", "gpt-5.4-mini")
    monkeypatch.setenv("OPENAI_MODEL_FAST", "gpt-5.4-nano")
    main = llm_cache.cached_llm(_groq(), model="openai/gpt-oss-120b", temperature=0, max_tokens=600)
    fast = llm_cache.cached_llm(_groq(), model="openai/gpt-oss-20b", temperature=0.6, max_tokens=400)
    # langchain-openai drops temperature for gpt-5* names itself (the raw API accepts 0)
    assert type(main).__name__ == "ChatOpenAI" and main.model_name == "gpt-5.4-mini" and main.temperature in (0, None)
    assert fast.model_name == "gpt-5.4-nano" and fast.max_tokens == 400


def test_reasoning_models_get_no_temperature(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_MODEL", "gpt-6-luna")
    client = llm_cache.cached_llm(_groq(), model="openai/gpt-oss-120b", temperature=0, max_tokens=600)
    assert client.model_name == "gpt-6-luna" and client.temperature is None


def test_test_fakes_are_never_swapped(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "openai")

    class ChatGroq:  # a test double with the same name
        def __init__(self, **kw):
            self.kw = kw
    assert isinstance(llm_cache.cached_llm(ChatGroq, model="x"), ChatGroq)


def test_unknown_provider_fails_loudly(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    with pytest.raises(RuntimeError, match="Unknown LLM_PROVIDER"):
        llm_cache.cached_llm(_groq(), model="openai/gpt-oss-120b")
