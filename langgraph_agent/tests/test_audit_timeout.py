"""Run 11: audit entries were silently lost when the database took over 2 s to connect.

A slow (but working) connection must still save the entry; only a real failure falls
back to memory, and that is logged as an error.
"""
import asyncio
import logging

import pytest

import database.audit_repository as ar


class _Cursor:
    def __init__(self, saved):
        self.saved = saved

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def execute(self, sql, params):
        self.saved.append(params)

    async def fetchone(self):
        return {"log_id": 1, "action": self.saved[-1][0]}


class _Conn:
    def __init__(self, saved):
        self.saved = saved

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    def cursor(self, row_factory=None):
        return _Cursor(self.saved)

    async def commit(self):
        pass


def _slow_connect(saved, delay):
    async def connect(url, connect_timeout=None):
        await asyncio.sleep(delay)
        return _Conn(saved)
    return connect


def test_default_timeout_is_long_enough_for_a_slow_neon_connection(monkeypatch):
    monkeypatch.delenv("AUDIT_DB_TIMEOUT", raising=False)
    assert ar.audit_connect_timeout() >= 10
    monkeypatch.setenv("AUDIT_DB_TIMEOUT", "nonsense")
    assert ar.audit_connect_timeout() == 10.0
    monkeypatch.setenv("AUDIT_DB_TIMEOUT", "0")
    assert ar.audit_connect_timeout() == 1.0


def test_slow_connection_still_saves_the_entry(monkeypatch):
    saved = []
    monkeypatch.setenv("AUDIT_DB_TIMEOUT", "5")
    monkeypatch.setattr(ar.psycopg.AsyncConnection, "connect", _slow_connect(saved, 2.5))  # was > the old 2 s limit
    repo = ar.AuditRepository(db_url="postgresql://fake")
    row = asyncio.run(repo.create_audit_log("RENT_SETTINGS_CHANGED", "pytest", "slow but fine"))
    assert saved and saved[0][0] == "RENT_SETTINGS_CHANGED" and row["log_id"] == 1
    assert repo._fallback_memory == []


def test_a_real_failure_is_logged_as_an_error(monkeypatch, caplog):
    monkeypatch.setenv("AUDIT_DB_TIMEOUT", "1")
    monkeypatch.setattr(ar.psycopg.AsyncConnection, "connect", _slow_connect([], 3))
    repo = ar.AuditRepository(db_url="postgresql://fake")
    with caplog.at_level(logging.ERROR, logger=ar.logger.name):
        asyncio.run(repo.create_audit_log("X_ACTION", "pytest", "db down"))
    assert len(repo._fallback_memory) == 1
    assert any("AUDIT LOG NOT SAVED" in r.message and "X_ACTION" in r.message for r in caplog.records)
