"""
Maintenance approvals: runs paused at maintenance/human_approval_node.

human_approval_node calls LangGraph's interrupt() with the proposed vendor, and the
master pipeline (app/pipeline.py) is compiled with the shared persistent checkpointer,
so a paused run survives restarts as checkpoint rows keyed by thread_id
("<channel>:<user_id>"). This module:

  * lists every thread whose *current* state has a pending vendor-approval interrupt;
  * resumes one with Command(resume={interrupt_id: "approve" | "reject"}).

Graph and thread discovery are injected so tests can use an in-memory graph.
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
from typing import Any, Awaitable, Callable, Dict, Iterable, List, Optional

from langgraph.types import Command

logger = logging.getLogger(__name__)

DECISIONS = ("approve", "reject")


class ApprovalNotPending(Exception):
    """No pending approval with that thread_id / interrupt_id (already decided or stale)."""


class ApprovalInProgress(Exception):
    """Another decision for the same thread is being applied right now."""


def is_vendor_approval(value: Any) -> bool:
    """True for the payload human_approval_node passes to interrupt()."""
    return isinstance(value, dict) and "proposed_vendor" in value and "ticket_id" in value


def split_thread_id(thread_id: str) -> tuple[Optional[str], str]:
    """'whatsapp:+92300...' -> ('whatsapp', '+92300...'). See pipeline.invoke_pipeline."""
    if ":" in thread_id:
        channel, user = thread_id.split(":", 1)
        return channel, user
    return None, thread_id


# Same deterministic id pipeline.handle_request uses for the dashboard transcript.
from app.utils.conversation import conversation_id_for  # noqa: E402,F401


async def postgres_interrupt_threads(limit: int = 200) -> List[str]:
    """Threads that ever recorded a top-level interrupt write (candidates only:
    writes of already-resumed checkpoints remain, so callers must confirm with
    aget_state)."""
    import psycopg

    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    async with await psycopg.AsyncConnection.connect(url, connect_timeout=10) as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT thread_id FROM checkpoint_writes
                WHERE channel = '__interrupt__' AND checkpoint_ns = ''
                GROUP BY thread_id
                ORDER BY max(checkpoint_id) DESC
                LIMIT %s;
                """,
                (limit,),
            )
            return [r[0] for r in await cur.fetchall()]


async def _default_graph():
    from app.pipeline import get_pipeline_graph

    return await get_pipeline_graph()


class MaintenanceApprovalService:
    def __init__(
        self,
        graph_getter: Callable[[], Awaitable[Any]] = _default_graph,
        thread_lister: Callable[[], Awaitable[Iterable[str]]] = postgres_interrupt_threads,
    ):
        self._graph_getter = graph_getter
        self._thread_lister = thread_lister
        self._locks: Dict[str, asyncio.Lock] = {}

    async def _pending_for(self, graph: Any, thread_id: str) -> List[Dict[str, Any]]:
        config = {"configurable": {"thread_id": thread_id}}
        state = await graph.aget_state(config)
        items = []
        for intr in getattr(state, "interrupts", ()) or ():
            if not is_vendor_approval(intr.value):
                continue
            v = intr.value
            channel, user = split_thread_id(thread_id)
            # The thread key is not always the person (VAPI: one thread per call);
            # the request on the paused state names who asked.
            req = (getattr(state, "values", None) or {}).get("request")
            if getattr(req, "user_id", None):
                user = req.user_id
            items.append({
                "thread_id": thread_id,
                "interrupt_id": intr.id,
                "channel": channel,
                "requester": user,
                "message": v.get("message") or "Approve vendor assignment?",
                "ticket_id": v.get("ticket_id"),
                "unit_id": v.get("unit_id"),
                "category": v.get("category"),
                "description": v.get("description"),
                "urgency": v.get("urgency"),
                "strategy_used": v.get("strategy_used"),
                "proposed_vendor": v.get("proposed_vendor") or {},
                "paused_at": getattr(state, "created_at", None),
            })
        return items

    async def list_pending(self) -> List[Dict[str, Any]]:
        graph = await self._graph_getter()
        threads = list(await self._thread_lister())
        out: List[Dict[str, Any]] = []
        for t in threads:
            try:
                out.extend(await self._pending_for(graph, t))
            except Exception as e:  # one unreadable thread must not hide the rest
                logger.warning(f"[approvals] could not read state for thread {t}: {e}")
        out.sort(key=lambda i: i.get("paused_at") or "", reverse=True)
        return out

    async def decide(self, thread_id: str, interrupt_id: str, decision: str) -> Dict[str, Any]:
        if decision not in DECISIONS:
            raise ValueError(f"decision must be one of {DECISIONS}")
        lock = self._locks.setdefault(thread_id, asyncio.Lock())
        if lock.locked():
            raise ApprovalInProgress(thread_id)
        async with lock:
            graph = await self._graph_getter()
            pending = await self._pending_for(graph, thread_id)
            item = next((p for p in pending if p["interrupt_id"] == interrupt_id), None)
            if item is None:
                raise ApprovalNotPending(thread_id)

            config = {"configurable": {"thread_id": thread_id}}
            result = await graph.ainvoke(Command(resume={interrupt_id: decision}), config)
            result = result or {}
            still_paused = bool(result.get("__interrupt__")) if isinstance(result, dict) else False
            return {
                **item,
                "decision": decision,
                "final_response": result.get("final_response") if isinstance(result, dict) else None,
                "still_paused": still_paused,
            }


maintenance_approval_service = MaintenanceApprovalService()
