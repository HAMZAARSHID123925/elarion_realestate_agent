"""
Escalation Repository — Phase 7 API Layer.

Canonical PostgreSQL data access for Human Escalations.
"""
import os
import logging
from typing import List, Dict, Any, Optional

import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv

load_dotenv()
logger = logging.getLogger(__name__)

def get_db_url() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL environment variable is not set")
    return url

class EscalationRepository:
    def __init__(self, db_url: Optional[str] = None):
        self._db_url = db_url

    def _url(self) -> str:
        return self._db_url or get_db_url()

    async def list_escalations(
        self,
        status: Optional[str] = None,
        assigned_to: Optional[str] = None,
        lease_id: Optional[str] = None,
        limit: int = 50,
        offset: int = 0
    ) -> List[Dict[str, Any]]:
        db_url = self._url()
        conditions = []
        params = []
        
        if status:
            conditions.append("status = %s")
            params.append(status)
        if assigned_to:
            conditions.append("assigned_to = %s")
            params.append(assigned_to)
        if lease_id:
            conditions.append("lease_id = %s")
            params.append(lease_id)
            
        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        
        sql = f"""
            SELECT escalation_id, lease_id, tenant_id, property_id,
                   escalation_reason, escalation_priority, status,
                   description, assigned_to, notified_at, manager_action,
                   manager_notes, resolved_at, created_at, updated_at
            FROM human_escalations
            {where_clause}
            ORDER BY created_at DESC
            LIMIT %s OFFSET %s;
        """
        params.extend([limit, offset])
        
        async with await psycopg.AsyncConnection.connect(db_url) as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                await cur.execute(sql, params)
                rows = await cur.fetchall()
                return [dict(r) for r in rows]

    async def update_escalation(
        self,
        escalation_id: int,
        updates: Dict[str, Any],
        actor: str = "system"
    ) -> bool:
        """
        Updates an escalation and optionally logs the action.
        """
        if not updates:
            return True

        db_url = self._url()
        set_clauses = []
        params = []
        
        allowed_fields = [
            "status", "assigned_to", "manager_action", "manager_notes", "resolved_at"
        ]
        
        for k, v in updates.items():
            if k in allowed_fields:
                set_clauses.append(f"{k} = %s")
                params.append(v)
                
        if not set_clauses:
            return True
            
        set_clauses.append("updated_at = CURRENT_TIMESTAMP")
        if str(updates.get("status") or "").upper() in ("RESOLVED", "CLOSED", "REJECTED") and "resolved_at" not in updates:
            set_clauses.append("resolved_at = CURRENT_TIMESTAMP")
        params.append(escalation_id)
        
        sql = f"UPDATE human_escalations SET {', '.join(set_clauses)} WHERE escalation_id = %s RETURNING status, lease_id, tenant_id;"
        
        async with await psycopg.AsyncConnection.connect(db_url) as conn:
            async with conn.cursor() as cur:
                await cur.execute(sql, params)
                row = await cur.fetchone()
                
                if row:
                    # Insert audit log if status changed or manager action occurred
                    event_type = "MANAGER_ACTION_RECEIVED" if "manager_action" in updates else "ESCALATION_UPDATED"
                    if updates.get("status") in ["RESOLVED", "CLOSED", "REJECTED"]:
                        event_type = "ESCALATION_RESOLVED"
                        
                    await cur.execute(
                        """
                        INSERT INTO escalation_audit_logs 
                        (escalation_id, lease_id, tenant_id, event_type, actor, details)
                        VALUES (%s, %s, %s, %s, %s, %s);
                        """,
                        (escalation_id, row[1], row[2], event_type, actor, psycopg.types.json.Jsonb(updates))
                    )
                
                await conn.commit()
                return cur.rowcount > 0

    async def attach_tenant(self, escalation_id: int, tenant_id: str, property_id: Optional[str]) -> bool:
        """P11-1: an emergency raised before the caller was identified gets the tenant
        once they are verified (only if it has no tenant yet)."""
        async with await psycopg.AsyncConnection.connect(self._url()) as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "UPDATE human_escalations SET tenant_id = %s, property_id = COALESCE(property_id, %s), "
                    "updated_at = CURRENT_TIMESTAMP WHERE escalation_id = %s AND tenant_id IS NULL",
                    (tenant_id, property_id, escalation_id))
                updated = cur.rowcount > 0
                if updated:
                    await cur.execute(
                        "INSERT INTO escalation_audit_logs (escalation_id, tenant_id, event_type, actor, details) "
                        "VALUES (%s, %s, 'ESCALATION_UPDATED', 'assistant', %s)",
                        (escalation_id, tenant_id, psycopg.types.json.Jsonb({"identified_tenant": tenant_id})))
            await conn.commit()
        return updated

    async def create_escalation(
        self,
        *,
        reason: str,
        priority: str,
        description: str,
        tenant_id: Optional[str] = None,
        lease_id: Optional[str] = None,
        property_id: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        actor: str = "system",
    ) -> int:
        """Creates an OPEN escalation for a real tenant (or for an unknown
        sender, with tenant/lease left empty) and its audit row. When only the
        tenant is known, the lease and property come from the tenant's current
        lease (C4: never from "the first row in the table")."""
        db_url = self._url()
        async with await psycopg.AsyncConnection.connect(db_url) as conn:
            async with conn.cursor(row_factory=dict_row) as cur:
                if tenant_id and not lease_id:
                    await cur.execute(
                        """
                        SELECT lease_id, property_id FROM leases
                        WHERE  tenant_id = %s
                        ORDER  BY (lower(status) = 'active') DESC, lease_end_date DESC NULLS LAST
                        LIMIT  1
                        """,
                        (tenant_id,),
                    )
                    lease = await cur.fetchone()
                    if lease:
                        lease_id = lease["lease_id"]
                        property_id = property_id or lease["property_id"]
                if tenant_id and not property_id:
                    await cur.execute("SELECT property_id FROM tenants WHERE tenant_id = %s", (tenant_id,))
                    row = await cur.fetchone()
                    if row:
                        property_id = row["property_id"]

                await cur.execute(
                    """
                    INSERT INTO human_escalations (
                        lease_id, tenant_id, property_id, escalation_reason,
                        escalation_priority, status, description, assigned_to, metadata
                    ) VALUES (%s, %s, %s, %s, %s, 'OPEN', %s, 'Property Manager', %s)
                    RETURNING escalation_id
                    """,
                    (lease_id, tenant_id, property_id, reason, priority, description,
                     psycopg.types.json.Jsonb(metadata or {})),
                )
                escalation_id = (await cur.fetchone())["escalation_id"]
                await cur.execute(
                    """
                    INSERT INTO escalation_audit_logs
                        (escalation_id, lease_id, tenant_id, event_type, actor, details)
                    VALUES (%s, %s, %s, 'ESCALATION_CREATED', %s, %s)
                    """,
                    (escalation_id, lease_id, tenant_id, actor,
                     psycopg.types.json.Jsonb({"reason": reason, "priority": priority, **(metadata or {})})),
                )
                await conn.commit()
                return escalation_id

    async def mark_notified(self, escalation_id: int, channel_status: str) -> None:
        """Records that a human alert was sent for this escalation (C3)."""
        db_url = self._url()
        async with await psycopg.AsyncConnection.connect(db_url) as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "UPDATE human_escalations SET notified_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP "
                    "WHERE escalation_id = %s",
                    (escalation_id,),
                )
                await cur.execute(
                    """
                    INSERT INTO escalation_audit_logs (escalation_id, event_type, actor, details)
                    VALUES (%s, 'MANAGER_NOTIFIED', 'system', %s)
                    """,
                    (escalation_id, psycopg.types.json.Jsonb({"alert_status": channel_status})),
                )
                await conn.commit()


escalation_repository = EscalationRepository()
