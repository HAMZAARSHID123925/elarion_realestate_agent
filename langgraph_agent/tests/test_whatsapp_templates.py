"""P4-5: business-started WhatsApp messages use free text only inside the
24-hour window and an approved template outside it; with no template configured
nothing is sent. The Graph API client is faked: nothing leaves the machine."""
import pytest

from app import whatsapp_send as ws
from app.core_workflows.rent_renewal.renewal_reminder import channels

TO = "+923710151072"


class FakeResponse:
    status_code = 200
    text = "ok"

    def json(self):
        return {"messages": [{"id": "wamid.TEST"}]}


@pytest.fixture
def graph(monkeypatch):
    posts = []

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, json=None, headers=None):
            posts.append({"url": url, "json": json})
            return FakeResponse()

    monkeypatch.setattr(channels.httpx, "AsyncClient", FakeClient)
    monkeypatch.setenv("WHATSAPP_ACCESS_TOKEN", "test-token")
    monkeypatch.setenv("WHATSAPP_PHONE_NUMBER_ID", "123")
    monkeypatch.setenv("OUTBOUND_ALLOWLIST", TO)
    return posts


def _window(monkeypatch, open_):
    async def fake(contact):
        return open_
    monkeypatch.setattr(ws, "within_window", fake)


@pytest.mark.asyncio
async def test_template_payload_shape(graph):
    res = await channels.dispatch_whatsapp_template(TO, "lease_renewal_reminder", "en", ["Ali", "1 Test St"])
    assert res["status"] == "SENT" and res["message_id"] == "wamid.TEST"
    body = graph[0]["json"]
    assert body["to"] == "923710151072" and body["type"] == "template"
    assert body["template"]["name"] == "lease_renewal_reminder"
    assert body["template"]["language"] == {"code": "en"}
    assert body["template"]["components"][0]["parameters"] == [
        {"type": "text", "text": "Ali"}, {"type": "text", "text": "1 Test St"}]


@pytest.mark.asyncio
async def test_template_respects_the_allowlist(graph, monkeypatch):
    monkeypatch.setenv("OUTBOUND_ALLOWLIST", "+923245096264")
    res = await channels.dispatch_whatsapp_template(TO, "lease_renewal_reminder", "en", ["x"])
    assert res["success"] is False and graph == []


@pytest.mark.asyncio
async def test_inside_the_window_sends_free_text(graph, monkeypatch):
    _window(monkeypatch, True)
    monkeypatch.setenv("WHATSAPP_TEMPLATE_RENEWAL_UPDATE", "lease_renewal_update")
    res = await ws.send_whatsapp(TO, "Full message\nwith lines", template_key="renewal_update", params=["a", "b", "c"])
    assert res["mode"] == "text" and res["status"] == "SENT"
    assert graph[0]["json"]["type"] == "text"
    assert graph[0]["json"]["text"]["body"] == "Full message\nwith lines"


@pytest.mark.asyncio
async def test_outside_the_window_sends_the_template(graph, monkeypatch):
    _window(monkeypatch, False)
    monkeypatch.setenv("WHATSAPP_TEMPLATE_RENEWAL_UPDATE", "lease_renewal_update")
    monkeypatch.setenv("WHATSAPP_TEMPLATE_LANGUAGE", "en_US")
    res = await ws.send_whatsapp(TO, "free text", template_key="renewal_update",
                                 params=["Test", "1 Test Street, Lahore", "approved.\nNext steps soon"])
    assert res["mode"] == "template" and res["template"] == "lease_renewal_update"
    sent = graph[0]["json"]["template"]
    assert sent["language"]["code"] == "en_US"
    assert [p["text"] for p in sent["components"][0]["parameters"]] == [
        "Test", "1 Test Street, Lahore", "approved. Next steps soon"]
    assert res["text"].startswith("Hi Test, there is an update on your lease renewal for 1 Test Street, Lahore:")


@pytest.mark.asyncio
async def test_outside_the_window_without_a_template_sends_nothing(graph, monkeypatch):
    _window(monkeypatch, False)
    monkeypatch.delenv("WHATSAPP_TEMPLATE_RENEWAL_REMINDER", raising=False)
    res = await ws.send_whatsapp(TO, "free text", template_key="renewal_reminder", params=["a"])
    assert res["status"] == "NO_TEMPLATE" and res["success"] is False
    assert "WHATSAPP_TEMPLATE_RENEWAL_REMINDER" in res["error"]
    assert graph == []


def test_clean_param_has_no_new_lines_or_long_spaces():
    assert ws.clean_param("a\n\nb\t   c      d") == "a b c d"
    assert ws.clean_param("") == "-"
    assert len(ws.clean_param("x" * 2000)) == 900


def test_template_bodies_do_not_start_or_end_with_a_variable():
    for t in ws.TEMPLATES.values():
        body = t["body"]
        assert not body.startswith("{{") and not body.rstrip(".").endswith("}}")
        assert body.count("{{") == len(t["params"])


@pytest.mark.asyncio
async def test_window_closed_for_an_unknown_number():
    """Read-only on the dev branch (or no DB: also closed)."""
    assert await ws.within_window("+920000000001") is False


needs_dev = pytest.mark.skipif(
    __import__("os").environ.get("ELARION_TEST_BRANCH_GUARD") != "1",
    reason="needs the Neon dev branch (.env.test)")


@needs_dev
@pytest.mark.asyncio
async def test_window_open_after_a_recent_tenant_message():
    """Dev branch only: a throwaway conversation with one tenant message, removed afterwards."""
    import os
    import psycopg
    from app.utils.conversation import conversation_id_for

    number = "+920000000777"
    cid = conversation_id_for("whatsapp", number)
    url = os.environ["DATABASE_URL"]
    async with await psycopg.AsyncConnection.connect(url) as conn:
        await conn.execute("INSERT INTO conversations (conversation_id, contact_name, channel) VALUES (%s, %s, 'whatsapp') "
                           "ON CONFLICT DO NOTHING", (cid, "P4-5 window test"))
        await conn.execute("INSERT INTO conversation_messages (conversation_id, sender_type, sender_name, content) "
                           "VALUES (%s, 'ai', 'bot', 'only the bot spoke')", (cid,))
        await conn.commit()
    try:
        assert await ws.within_window(number) is False  # our own message doesn't open it
        async with await psycopg.AsyncConnection.connect(url) as conn:
            await conn.execute("INSERT INTO conversation_messages (conversation_id, sender_type, sender_name, content) "
                               "VALUES (%s, 'tenant', 'x', 'hi')", (cid,))
            await conn.commit()
        assert await ws.within_window("920000000777") is True  # Meta's format, same conversation
    finally:
        async with await psycopg.AsyncConnection.connect(url) as conn:
            await conn.execute("DELETE FROM conversation_messages WHERE conversation_id = %s", (cid,))
            await conn.execute("DELETE FROM conversations WHERE conversation_id = %s", (cid,))
            await conn.commit()
