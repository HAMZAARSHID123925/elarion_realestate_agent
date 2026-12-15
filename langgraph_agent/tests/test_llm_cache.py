"""P7-5: LLM clients are built once and reused (building one loads SSL certs and
blocked the event loop for ~1.5 s per turn, delaying the voice filler)."""
from app.utils import llm_cache


class _Fake:
    built = 0

    def __init__(self, **kwargs):
        _Fake.built += 1
        self.kwargs = kwargs


class _Other(_Fake):
    pass


def setup_function():
    llm_cache.clear()
    _Fake.built = 0


def test_same_settings_reuse_one_client():
    a = llm_cache.cached_llm(_Fake, model="m", temperature=0)
    b = llm_cache.cached_llm(_Fake, temperature=0, model="m")
    assert a is b and _Fake.built == 1


def test_different_settings_or_class_get_new_clients():
    a = llm_cache.cached_llm(_Fake, model="m", temperature=0)
    b = llm_cache.cached_llm(_Fake, model="m", temperature=0, max_tokens=400)
    c = llm_cache.cached_llm(_Other, model="m", temperature=0)
    assert a is not b and a is not c and not isinstance(a, _Other)


def test_changed_api_key_gets_new_client(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k1")
    a = llm_cache.cached_llm(_Fake, model="m")
    monkeypatch.setenv("GROQ_API_KEY", "k2")
    assert llm_cache.cached_llm(_Fake, model="m") is not a


def test_get_llm_helpers_return_cached_clients(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-key")
    from app.orchestrator.nodes import get_llm as orchestrator_llm
    from app.core_workflows.faq.nodes.common import get_llm as faq_llm
    from app.core_workflows.maintenance.nodes.common import get_llm as maintenance_llm
    for make in (orchestrator_llm, faq_llm, maintenance_llm):
        assert make() is make()
