"""
Data for the dashboard Leasing page (P4-9): leases coming up for renewal,
reminders sent, tenants' answers and the manager's decisions -- all read from
Neon (leases, renewal_reminders, renewal_intents, manager_notifications).
"""
from __future__ import annotations

import json
import os
from datetime import date, datetime, timezone
from typing import Any, Dict, List

import psycopg
from psycopg.rows import dict_row

from app.core_workflows.rent_renewal.lease_context import RENEWAL_WINDOW_DAYS

RENEWAL_TYPES = ["RENEWAL_INTENT_YES", "RENEWAL_NEGOTIATION"]


def _iso(v: Any) -> Any:
    # The renewal tables use "timestamp without time zone" written on a GMT
    # server: send them as UTC, or a browser reads them as its local time (P4-11).
    if isinstance(v, datetime):
        return (v.replace(tzinfo=timezone.utc) if v.tzinfo is None else v).isoformat()
    return v.isoformat() if isinstance(v, date) else v


def _row(r: Dict[str, Any]) -> Dict[str, Any]:
    out = {k: _iso(v) for k, v in r.items()}
    for k in ("monthly_rent", "proposed_rent"):
        if out.get(k) is not None:
            out[k] = float(out[k])
    for k in ("metadata", "details"):
        if isinstance(out.get(k), str):
            out[k] = json.loads(out[k])
    return out


async def overview(limit: int = 50) -> Dict[str, Any]:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    async with await psycopg.AsyncConnection.connect(url) as conn:
        async with conn.cursor(row_factory=dict_row) as cur:
            # Active leases ending within the renewal window, or already ended (holdover).
            await cur.execute(
                """
                SELECT l.lease_id, l.tenant_id, t.name AS tenant_name, t.phone_or_email AS tenant_contact,
                       l.property_id, COALESCE(p.address, p.title) AS property_address, l.unit_id,
                       l.lease_end_date, (l.lease_end_date - CURRENT_DATE) AS days_left, l.monthly_rent,
                       COALESCE(p.currency, (SELECT co.currency FROM companies co
                                 WHERE co.company_id = COALESCE(p.company_id, 'C-DEFAULT'))) AS currency,
                       rr.sent_at AS last_reminder_at, rr.status AS last_reminder_status,
                       rr.reminder_type AS last_reminder_type, rr.metadata->>'mode' AS last_reminder_mode,
                       ri.intent AS latest_intent, ri.renewal_status AS latest_intent_status,
                       ri.created_at AS latest_intent_at, ri.tenant_response AS latest_intent_text,
                       mn.notification_id AS request_id, mn.status AS request_status,
                       mn.details->>'decided_at' AS decided_at
                FROM   leases l
                JOIN   tenants t ON t.tenant_id = l.tenant_id
                LEFT JOIN properties p ON p.property_id = l.property_id
                LEFT JOIN LATERAL (SELECT * FROM renewal_reminders r WHERE r.lease_id = l.lease_id
                                   ORDER BY r.sent_at DESC LIMIT 1) rr ON TRUE
                LEFT JOIN LATERAL (SELECT * FROM renewal_intents i WHERE i.lease_id = l.lease_id
                                   ORDER BY i.created_at DESC LIMIT 1) ri ON TRUE
                LEFT JOIN LATERAL (SELECT * FROM manager_notifications n WHERE n.lease_id = l.lease_id
                                   AND n.notification_type = ANY(%s) ORDER BY n.created_at DESC LIMIT 1) mn ON TRUE
                WHERE  lower(l.status) = 'active' AND l.lease_end_date <= CURRENT_DATE + %s
                ORDER BY l.lease_end_date ASC
                LIMIT %s
                """,
                (RENEWAL_TYPES, RENEWAL_WINDOW_DAYS, limit),
            )
            expiring = [_row(r) for r in await cur.fetchall()]

            await cur.execute(
                """
                SELECT r.reminder_id, r.lease_id, r.tenant_id, t.name AS tenant_name, r.channel, r.recipient,
                       r.reminder_type, r.status, r.sent_at, r.error_message,
                       r.metadata->>'mode' AS mode, r.metadata->>'template' AS template
                FROM   renewal_reminders r LEFT JOIN tenants t ON t.tenant_id = r.tenant_id
                ORDER BY r.sent_at DESC LIMIT %s
                """,
                (limit,),
            )
            reminders = [_row(r) for r in await cur.fetchall()]

            await cur.execute(
                """
                SELECT i.intent_id, i.lease_id, i.tenant_id, t.name AS tenant_name, i.intent, i.renewal_status,
                       i.tenant_response, i.confidence, i.proposed_rent, i.requested_term, i.created_at
                FROM   renewal_intents i LEFT JOIN tenants t ON t.tenant_id = i.tenant_id
                ORDER BY i.created_at DESC LIMIT %s
                """,
                (limit,),
            )
            intents = [_row(r) for r in await cur.fetchall()]

            await cur.execute(
                """
                SELECT n.notification_id, n.notification_type, n.lease_id, n.tenant_id, t.name AS tenant_name,
                       n.status, n.created_at, n.updated_at,
                       n.details->>'decision' AS decision, n.details->>'manager_note' AS manager_note,
                       n.details->>'decided_by' AS decided_by, n.details->>'decided_at' AS decided_at,
                       n.details->>'tenant_notice_status' AS tenant_notice_status,
                       n.details->>'tenant_notice_mode' AS tenant_notice_mode,
                       n.details->>'alert_status' AS alert_status
                FROM   manager_notifications n LEFT JOIN tenants t ON t.tenant_id = n.tenant_id
                WHERE  n.notification_type = ANY(%s)
                ORDER BY n.updated_at DESC LIMIT %s
                """,
                (RENEWAL_TYPES, limit),
            )
            decisions = [_row(r) for r in await cur.fetchall()]

            await cur.execute(
                """
                SELECT
                  (SELECT count(*) FROM renewal_reminders WHERE sent_at >= CURRENT_TIMESTAMP - interval '30 days'
                          AND status IN ('SENT', 'DELIVERED', 'MOCKED')) AS reminders_sent_30d,
                  (SELECT count(*) FROM manager_notifications WHERE notification_type = ANY(%s)
                          AND status IN ('PENDING', 'INFO_REQUESTED')) AS awaiting_decision,
                  (SELECT count(*) FROM manager_notifications WHERE notification_type = ANY(%s)
                          AND status = 'APPROVED') AS approved,
                  (SELECT count(*) FROM manager_notifications WHERE notification_type = ANY(%s)
                          AND status = 'DECLINED') AS declined
                """,
                (RENEWAL_TYPES, RENEWAL_TYPES, RENEWAL_TYPES),
            )
            counts = dict(await cur.fetchone())

    counts["expiring"] = len(expiring)
    counts["window_days"] = RENEWAL_WINDOW_DAYS
    return {"expiring": expiring, "reminders": reminders, "intents": intents, "decisions": decisions,
            "counts": counts}
