"""C1 regression: MCP server subprocesses must use the parent's environment
(DATABASE_URL included) and never fall back to reading langgraph_agent/.env."""
import os
import subprocess
import sys

from dotenv import dotenv_values

from app.core_workflows.faq.mcp_client import PropertySearchMCPClient
from app.core_workflows.maintenance.mcp_client import MaintenanceMCPClient
from app.utils.stdio_mcp import PARENT_ENV_MARKER, child_process_env

LG = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SENTINEL_URL = "postgresql://sentinel:pw@sentinel-host.invalid/sentinel_db"


def test_child_env_carries_database_url_and_marker(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", SENTINEL_URL)
    env = child_process_env()
    assert env["DATABASE_URL"] == SENTINEL_URL
    assert env[PARENT_ENV_MARKER] == "1"


def test_child_env_prepends_pythonpath(monkeypatch):
    monkeypatch.setenv("PYTHONPATH", "existing")
    env = child_process_env(extra_pythonpath="first")
    assert env["PYTHONPATH"] == "first" + os.pathsep + "existing"


def test_both_clients_pass_database_url(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", SENTINEL_URL)
    for cls in (MaintenanceMCPClient, PropertySearchMCPClient):
        params = cls()._server_params()
        assert params.env is not None, cls.__name__
        assert params.env.get("DATABASE_URL") == SENTINEL_URL, cls.__name__
        assert params.env.get(PARENT_ENV_MARKER) == "1", cls.__name__


def _minimal_env(**extra):
    keep = ("PATH", "SYSTEMROOT", "SystemRoot", "TEMP", "TMP", "USERPROFILE", "HOME", "COMSPEC")
    env = {k: os.environ[k] for k in keep if k in os.environ}
    env.update(extra)
    return env


def test_mcp_server_ignores_dotenv_when_launched_by_parent():
    """Importing mcp_server with the marker set must not load any .env key."""
    dotenv_keys = [k for k in dotenv_values(os.path.join(LG, ".env")) if k != "DATABASE_URL"]
    code = (
        "import os, json, mcp_server; "
        f"keys = {dotenv_keys!r}; "
        "print(json.dumps({'url': mcp_server.DATABASE_URL, "
        "'leaked': [k for k in keys if k in os.environ]}))"
    )
    env = _minimal_env(DATABASE_URL=SENTINEL_URL, **{PARENT_ENV_MARKER: "1"})
    out = subprocess.run([sys.executable, "-c", code], cwd=LG, env=env,
                         capture_output=True, text=True, timeout=120)
    assert out.returncode == 0, out.stderr[-2000:]
    import json
    data = json.loads(out.stdout.strip().splitlines()[-1])
    assert data["url"] == SENTINEL_URL
    assert data["leaked"] == []  # names only, never values


def test_mcp_server_fails_loudly_without_database_url():
    env = _minimal_env(**{PARENT_ENV_MARKER: "1"})
    out = subprocess.run([sys.executable, "-c", "import mcp_server"], cwd=LG, env=env,
                         capture_output=True, text=True, timeout=120)
    assert out.returncode != 0
    assert "DATABASE_URL is not set" in out.stderr
