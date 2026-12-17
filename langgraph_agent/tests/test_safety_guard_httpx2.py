"""The OpenAI SDK (3.x) sends through its own httpx fork, httpx2. The outbound guard
must cover it, or tests could reach OpenAI (or anything else on httpx2) unblocked."""
import pytest


def test_httpx2_is_guarded():
    httpx2 = pytest.importorskip("httpx2")
    import safety_guard
    assert httpx2.AsyncClient.send.__name__ == "asend" and httpx2.Client.send.__name__ == "send"
    safety_guard.BLOCKED_HTTP_HOSTS.add("blocked.example")
    try:
        with pytest.raises(safety_guard.BlockedInTests):
            httpx2.Client().get("https://blocked.example/x")
    finally:
        safety_guard.BLOCKED_HTTP_HOSTS.discard("blocked.example")
