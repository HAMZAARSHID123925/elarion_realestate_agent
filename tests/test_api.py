"""
API smoke tests for the current FastAPI app (langgraph_agent/app/server.py).

Replaces the old tests for the removed port-8001 `langgraph_agent.api` module.
The pipeline and DB are mocked, so these run offline.
"""
import os
import sys
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
AGENT_DIR = os.path.join(ROOT, "langgraph_agent")
for p in (ROOT, AGENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

os.environ.setdefault("ENABLE_BACKGROUND_SCHEDULER", "false")

from app.server import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    # Context manager runs lifespan startup/shutdown.
    with patch("app.server.close_checkpointer", new=AsyncMock()):
        with TestClient(app) as c:
            yield c


def test_health_endpoint(client):
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "elarion-core-api"


def test_ready_endpoint_reports_db_down(client):
    with patch("app.api.routers.health.tenant_repository.check_connection",
               new=AsyncMock(side_effect=RuntimeError("db down"))):
        response = client.get("/ready")
    assert response.status_code == 503
    assert response.json()["status"] == "not_ready"


def test_ready_endpoint_reports_db_up(client):
    with patch("app.api.routers.health.tenant_repository.check_connection",
               new=AsyncMock(return_value=True)):
        response = client.get("/ready")
    assert response.status_code == 200
    assert response.json()["database"] == "connected"


def _turn(**over):
    from app.pipeline import TurnResult
    base = dict(final_response="Your ticket #TKT-1 has been logged.", intent="maintenance",
                department="maintenance", active_department=None, conversation_id="TF-abc",
                tenant_id="T-100", escalation_id=None, awaiting_approval=False)
    base.update(over)
    return TurnResult(**base)


def test_pipeline_message_returns_pipeline_reply(client):
    with patch("app.pipeline.handle_request_detailed", new=AsyncMock(return_value=_turn())) as handle:
        response = client.post("/api/v1/pipeline/message", json={
            "channel": "api", "user_id": "+923001234567",
            "text": "My kitchen sink is leaking",
        })
    assert response.status_code == 200
    data = response.json()
    assert data["final_response"] == "Your ticket #TKT-1 has been logged."
    assert data["user_id"] == "+923001234567"
    # M5: the real classification, not a hard-coded "Processed" / "orchestrator"
    assert data["intent"] == "maintenance"
    assert data["active_department"] == "maintenance"
    assert data["tenant_id"] == "T-100"
    handle.assert_awaited_once()
    assert handle.await_args.kwargs["raw_text"] == "My kitchen sink is leaking"


def test_pipeline_message_error_returns_500(client):
    with patch("app.pipeline.handle_request_detailed", new=AsyncMock(side_effect=RuntimeError("boom"))):
        response = client.post("/api/v1/pipeline/message", json={
            "user_id": "u1", "text": "hello",
        })
    assert response.status_code == 500


def test_pipeline_message_validation_error(client):
    response = client.post("/api/v1/pipeline/message", json={"text": "missing user_id"})
    assert response.status_code in (400, 422)
