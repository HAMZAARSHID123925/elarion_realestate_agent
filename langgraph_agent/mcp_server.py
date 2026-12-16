"""
MCP Server — Stage 3 (Real Postgres via psycopg async, stdio transport)

Windows note: psycopg async requires SelectorEventLoop, not ProactorEventLoop.
We force this before FastMCP starts its own loop.
"""

import os
import sys
import json
import uuid
import asyncio

# ── Force SelectorEventLoop on Windows BEFORE anything asyncio-related ──
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from dotenv import load_dotenv
import psycopg
from psycopg_pool import AsyncConnectionPool
from mcp.server.fastmcp import FastMCP

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from app.constants import normalize_urgency, URGENCY_EMERGENCY  # noqa: E402
from app.utils.phone import normalize_contact
from app.utils.vendor_ranking import rank_vendors  # noqa: E402

# Launched by the app's MCP client: use only the environment it passed (C1).
# Run by hand (`python mcp_server.py`): read langgraph_agent/.env explicitly.
_ENV_FROM_PARENT = os.getenv("ELARION_MCP_ENV_FROM_PARENT") == "1"
if not _ENV_FROM_PARENT:
    load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"))

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise ValueError(
        "DATABASE_URL is not set in the environment"
        + (" passed by the parent process." if _ENV_FROM_PARENT else ".")
    )

# ── MCP server ────────────────────────────────────────────────────────
mcp = FastMCP("MaintenanceServer")


# ── DB helper: Async Connection Pool ──────────────────────────────────
pool = None
_pool_loop = None   # the event loop the pool was opened on

async def get_pool():
    """One pool per event loop. A pool opened on a loop that has since closed (an earlier
    asyncio.run, e.g. one test after another) can't be used, so a new one is opened."""
    global pool, _pool_loop
    loop = asyncio.get_running_loop()
    if pool is not None and _pool_loop is not loop:
        if _pool_loop is not None and not _pool_loop.is_closed():
            print("mcp_server: pool belongs to another running loop; opening a new one", file=sys.stderr)
        pool = None
    if pool is None:
        pool = AsyncConnectionPool(conninfo=DATABASE_URL, min_size=1, max_size=5, open=False)
        await pool.open()
        _pool_loop = loop
    return pool


# ── Internal helper — NOT exposed as an MCP tool ──────────────────────
async def _write_audit_log(cur, action: str, details: str, actor: str,
                            before_state, after_state) -> None:
    """Write an audit row inside the caller's cursor/transaction."""
    await cur.execute(
        """
        INSERT INTO audit_logs (action, details, actor, before_state, after_state)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (
            action,
            details,
            actor,
            json.dumps(before_state) if before_state else None,
            json.dumps(after_state)  if after_state  else None,
        ),
    )
    print(f"[AUDIT LOG] {actor} | {action}: {details}", file=sys.stderr)


# ── Tool: lookup_tenant ───────────────────────────────────────────────
@mcp.tool()
async def lookup_tenant(phone_or_email: str) -> str:
    """
    Look up a tenant by phone number or email.
    Returns tenant_id, name, unit_id, and property_id (resolved via unit join).

    The input is normalized first (phone -> E.164, email -> lower-case), the
    same way contacts are stored (C2), so "923...", "03...", "+92 3..." all match.
    """
    contact = normalize_contact(phone_or_email)
    if not contact:
        return json.dumps({"error": "Tenant not found"})
    db_pool = await get_pool()
    async with db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT t.tenant_id, t.name, t.unit_id, u.property_id
                FROM   tenants t
                JOIN   units   u ON u.unit_id = t.unit_id
                WHERE  t.phone_or_email = %s
                """,
                (contact,),
            )
            row = await cur.fetchone()

    if row:
        return json.dumps({
            "tenant_id":   row[0],
            "name":        row[1],
            "unit_id":     row[2],
            "property_id": row[3],
        })
    return json.dumps({"error": "Tenant not found"})


# ── Tool: lookup_tenant_by_name ───────────────────────────────────────
@mcp.tool()
async def lookup_tenant_by_name(name: str) -> str:
    """
    Look up a tenant by exact name (case-insensitive).
    Returns tenant_id, name, unit_id, and property_id (resolved via unit join).
    """
    db_pool = await get_pool()
    async with db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT t.tenant_id, t.name, t.unit_id, u.property_id
                FROM   tenants t
                JOIN   units   u ON u.unit_id = t.unit_id
                WHERE  t.name ILIKE %s
                """,
                (name,),
            )
            row = await cur.fetchone()

    if row:
        return json.dumps({
            "tenant_id":   row[0],
            "name":        row[1],
            "unit_id":     row[2],
            "property_id": row[3],
        })
    return json.dumps({"error": "Tenant not found"})


# ── Tool: lookup_tenant_by_unit ───────────────────────────────────────
@mcp.tool()
async def lookup_tenant_by_unit(unit_id: str) -> str:
    """
    Look up a tenant by their unit_id, unit_number, or mention (e.g. 'Unit 204', '204', 'U-204').
    Returns tenant_id, name, unit_id, and property_id.
    """
    if not unit_id:
        return json.dumps({"error": "Unit not specified"})

    import re
    clean_val = str(unit_id).strip()
    norm = re.sub(r'(?i)^(unit|apt|apartment|house|flat|u)[\s\-#]*', '', clean_val).strip()
    # P7-6: exact match only (after dropping "Unit"/"Apt"/"U-"). The old substring
    # match turned unit 'h' into "House 12" and identified a stranger as its tenant.
    if not any(ch.isdigit() for ch in norm):
        return json.dumps({"error": f"Unit {clean_val!r} not found"})

    db_pool = await get_pool()
    async with db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT t.tenant_id, t.name, u.unit_id, u.property_id
                FROM   units u
                LEFT JOIN tenants t ON t.unit_id = u.unit_id
                WHERE  lower(u.unit_id) = lower(%s)
                   OR  lower(u.unit_number) = lower(%s)
                   OR  lower(regexp_replace(u.unit_id, '^U-', '', 'i')) = lower(%s)
                   OR  lower(regexp_replace(u.unit_number,
                             '^(unit|apt|apartment|house|flat)[[:space:]#.-]*', '', 'i')) = lower(%s)
                ORDER BY t.tenant_id NULLS LAST
                LIMIT 1
                """,
                (clean_val, clean_val, norm, norm),
            )
            row = await cur.fetchone()

    if row:
        fallback_tenant_id = row[0] or f"T-{row[2].replace('U-', '') if row[2] else 'GUEST'}"
        return json.dumps({
            "tenant_id":   fallback_tenant_id,
            "name":        row[1] or "Resident",
            "unit_id":     row[2],
            "property_id": row[3],
        })
    return json.dumps({"error": "Tenant / Unit not found"})


# ── Tool: tenants_on_unit (P11-1 identity check) ─────────────────────
@mcp.tool()
async def tenants_on_unit(unit: str) -> str:
    """
    Every tenant on one unit, for the identity check (name AND unit must match).
    Exact match on unit_id or unit_number, with or without "U-" / "Unit" / "Apt"...
    A value without a digit is never a unit. Never invents a tenant.
    """
    import re
    clean_val = str(unit or "").strip()
    norm = re.sub(r'(?i)^(unit|apt|apartment|house|flat|suite|u)[\s.\-#]*', '', clean_val).strip()
    if not any(ch.isdigit() for ch in norm):
        return json.dumps({"tenants": []})
    db_pool = await get_pool()
    async with db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT t.tenant_id, t.name, u.unit_id, u.property_id, u.unit_number
                FROM   units u
                JOIN   tenants t ON t.unit_id = u.unit_id
                WHERE  lower(u.unit_id) = lower(%s)
                   OR  lower(u.unit_number) = lower(%s)
                   OR  lower(regexp_replace(u.unit_id, '^U-', '', 'i')) = lower(%s)
                   OR  lower(regexp_replace(u.unit_number,
                             '^(unit|apt|apartment|house|flat|suite)[[:space:]#.-]*', '', 'i')) = lower(%s)
                   OR  lower(regexp_replace(regexp_replace(u.unit_number, '[[:space:]]*\\(.*\\)$', ''),
                             '^(unit|apt|apartment|house|flat|suite)[[:space:]#.-]*', '', 'i')) = lower(%s)
                ORDER BY t.tenant_id
                LIMIT 20
                """,
                (clean_val, clean_val, norm, norm, norm),
            )
            rows = await cur.fetchall()
    return json.dumps({"tenants": [
        {"tenant_id": r[0], "name": r[1], "unit_id": r[2], "property_id": r[3], "unit_number": r[4]} for r in rows]})


# ── Tool: lookup_property ─────────────────────────────────────────────
@mcp.tool()
async def lookup_property(unit_id: str) -> str:
    """
    Look up a property by unit_id or unit_number (joins units to properties).
    Returns unit_id, property_id, address, unit_number, city, country.
    """
    if not unit_id:
        return json.dumps({"error": "Unit not specified"})

    import re
    clean_val = str(unit_id).strip()
    norm = re.sub(r'(?i)^(unit|apt|apartment|house|flat|u)[\s\-#]*', '', clean_val).strip()

    db_pool = await get_pool()
    async with db_pool.connection() as conn:
        async with conn.cursor() as cur:
            await cur.execute(
                """
                SELECT u.unit_id, u.property_id, p.address, u.unit_number, p.city, p.country
                FROM   units      u
                JOIN   properties p ON p.property_id = u.property_id
                WHERE  u.unit_id ILIKE %s
                   OR  u.unit_number ILIKE %s
                   OR  u.unit_id ILIKE %s
                   OR  u.unit_number ILIKE %s
                   OR  %s ILIKE '%%' || u.unit_number || '%%'
                   OR  %s ILIKE '%%' || u.unit_id || '%%'
                LIMIT 1
                """,
                (clean_val, clean_val, f"%{norm}%", f"%{norm}%", clean_val, clean_val),
            )
            row = await cur.fetchone()

    if row:
        return json.dumps({
            "unit_id":     row[0],
            "property_id": row[1],
            "address":     row[2],
            "unit_number": row[3],
            "city":        row[4],
            "country":     row[5],
        })
    return json.dumps({"error": "Unit / property not found"})


async def _find_unfinished_ticket(cur, unit_id: str, category: str, emergency: bool = False):
    """The newest ticket for this unit + category that is not finished yet
    (OPEN, ASSIGNED, IN_PROGRESS, ...), or None. One rule for both the early
    duplicate check (find_open_ticket) and create_ticket.

    emergency: an emergency is only a duplicate of another unfinished
    emergency, and a routine request only of another unfinished routine
    ticket. Gas leaks are category plumbing, so without this a dripping sink
    would swallow a gas leak, or (seen live) a gas ticket would swallow a sink leak."""
    await cur.execute(
        """
        SELECT t.ticket_id, t.status, t.assignment_status, t.urgency,
               t.created_at, v.name
        FROM   maintenance_tickets t
        LEFT JOIN vendors v ON v.vendor_id = t.vendor_id
        WHERE  t.unit_id = %s AND t.category = %s
          AND  UPPER(t.status) NOT IN ('CLOSED', 'RESOLVED', 'COMPLETED', 'CANCELLED')
          AND  ((LOWER(COALESCE(t.urgency, '')) = 'emergency') = %s)
        ORDER BY t.created_at DESC
        LIMIT 1
        """,
        (unit_id, category, bool(emergency)),
    )
    row = await cur.fetchone()
    if not row:
        return None
    return {
        "ticket_id": row[0], "status": row[1], "assignment_status": row[2],
        "urgency": row[3], "created_at": str(row[4]), "vendor_name": row[5],
    }


@mcp.tool()
async def find_open_ticket(unit_id: str, category: str, is_emergency: bool = False) -> str:
    """
    Early duplicate check: is there an unfinished ticket for this unit and
    category, of the same kind (emergency vs routine)? Read-only. Returns {"status": "found", "existing_ticket": {...}}
    or {"status": "none"}.
    """
    if not unit_id or not category:
        return json.dumps({"error": "unit_id and category are required"})
    db_pool = await get_pool()
    async with db_pool.connection() as conn:
        async with conn.cursor() as cur:
            existing = await _find_unfinished_ticket(cur, unit_id, category, emergency=is_emergency)
    if existing:
        return json.dumps({"status": "found", "existing_ticket": existing})
    return json.dumps({"status": "none"})


# ── Tool: create_ticket ───────────────────────────────────────────────
@mcp.tool()
async def create_ticket(
    tenant_id:           str,
    unit_id:             str,
    category:            str,
    description:         str,
    urgency:             str,
    permission_to_enter: str,
    pets_present:        str,
    idempotency_key:     str,
    source_channel:      str = "api",
    created_by:          str = "system",
) -> str:
    """
    Create a maintenance ticket against Postgres.

    Guarantees:
    - Idempotency  : same idempotency_key returns existing ticket without a new row.
    - Duplicate    : rejects if an OPEN ticket already exists for unit+category.
    - Audit        : writes audit_logs row inside the same transaction.
    - property_id  : resolved from unit_id (tenant -> unit -> property join).
    """
    try:
        db_pool = await get_pool()
        async with db_pool.connection() as conn:
            async with conn.cursor() as cur:

                # 1 -- Idempotency check ----------------------------------
                await cur.execute(
                    "SELECT ticket_id FROM maintenance_tickets WHERE idempotency_key = %s",
                    (idempotency_key,),
                )
                existing = await cur.fetchone()
                if existing:
                    ticket_id = existing[0]
                    await _write_audit_log(
                        cur,
                        action="CREATE_TICKET_IDEMPOTENT",
                        details=f"Idempotent replay for key {idempotency_key} -> ticket {ticket_id}",
                        actor=created_by,
                        before_state=None,
                        after_state={"ticket_id": ticket_id},
                    )
                    await conn.commit()
                    # Fetch full row to return
                    await cur.execute(
                        "SELECT ticket_id, tenant_id, unit_id, category, urgency, status "
                        "FROM maintenance_tickets WHERE ticket_id = %s",
                        (ticket_id,),
                    )
                    row = await cur.fetchone()
                    return json.dumps({
                        "status": "success",
                        "idempotent": True,
                        "ticket": {
                            "ticket_id": row[0], "tenant_id": row[1],
                            "unit_id":   row[2], "category":  row[3],
                            "urgency":   row[4], "status":    row[5],
                        },
                    })
    
                # 2 -- Duplicate open-ticket check ------------------------
                # Any ticket for this unit + category that is not finished yet
                # counts (OPEN, ASSIGNED, IN_PROGRESS, ...). The tenant is told
                # the existing ticket's number and status (H4).
                is_emergency = normalize_urgency(urgency, default=None) == URGENCY_EMERGENCY
                existing = await _find_unfinished_ticket(cur, unit_id, category, emergency=is_emergency)
                if existing:
                    dup_id = existing["ticket_id"]
                    await _write_audit_log(
                        cur,
                        action="CREATE_TICKET_DUPLICATE",
                        details=f"Duplicate of unfinished ticket {dup_id} for unit {unit_id}, category {category}",
                        actor=created_by,
                        before_state=None,
                        after_state={"existing_ticket_id": dup_id},
                    )
                    await conn.commit()
                    return json.dumps({
                        "status": "duplicate",
                        "message": (
                            f"An unfinished ticket for '{category}' already exists at "
                            f"unit {unit_id}: {dup_id} ({existing['status']})."
                        ),
                        "existing_ticket_id": dup_id,
                        "existing_ticket": existing,
                    })

                # 3 -- Resolve property_id --------------------------------
                await cur.execute(
                    "SELECT property_id FROM units WHERE unit_id = %s", (unit_id,)
                )
                prop_row    = await cur.fetchone()
                property_id = prop_row[0] if prop_row else None
    
                # Canonical urgency label before it hits the DB
                urgency = normalize_urgency(urgency, default="low")

                # 4 -- Insert new ticket ----------------------------------
                new_id = f"TKT-{str(uuid.uuid4())[:8]}"
                await cur.execute(
                    """
                    INSERT INTO maintenance_tickets (
                        ticket_id, tenant_id, property_id, unit_id,
                        category, description, urgency,
                        permission_to_enter, pets_present,
                        status, source_channel, created_by, idempotency_key
                    ) VALUES (%s,%s,%s,%s, %s,%s,%s, %s,%s, 'OPEN',%s,%s,%s)
                    """,
                    (
                        new_id, tenant_id, property_id, unit_id,
                        category, description, urgency,
                        permission_to_enter, pets_present,
                        source_channel, created_by, idempotency_key,
                    ),
                )
    
                # 5 -- Audit log ------------------------------------------
                after_state = {
                    "ticket_id":   new_id,
                    "tenant_id":   tenant_id,
                    "unit_id":     unit_id,
                    "property_id": property_id,
                    "category":    category,
                    "urgency":     urgency,
                    "status":      "OPEN",
                }
                await _write_audit_log(
                    cur,
                    action="CREATE_TICKET_SUCCESS",
                    details=f"Ticket {new_id} created for unit {unit_id}, category {category}",
                    actor=created_by,
                    before_state=None,
                    after_state=after_state,
                )
    
                await conn.commit()
    
            return json.dumps({"status": "success", "idempotent": False, "ticket": after_state})
    except psycopg.Error as e:
        return json.dumps({"status": "error", "message": f"Database error: {str(e)}"})
    except Exception as e:
        return json.dumps({"status": "error", "message": f"Server error: {str(e)}"})


# ── Tool: get_ticket_status ───────────────────────────────────────────
@mcp.tool()
async def get_ticket_status(tenant_id: str, ticket_id: str = "") -> str:
    """
    Maintenance tickets for one tenant, for "any update on my request?".

    Only the given tenant's tickets are ever returned. With ticket_id, just
    that ticket (if it belongs to the tenant). Otherwise up to 5 tickets:
    unfinished ones first, newest first. Each has status, assignment status,
    vendor name, urgency, category, description, created_at and the time of
    the last status change.
    """
    if not tenant_id:
        return json.dumps({"status": "error", "message": "tenant_id is required"})
    try:
        db_pool = await get_pool()
        async with db_pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    """
                    SELECT t.ticket_id, t.status, t.assignment_status, t.urgency, t.category,
                           t.description, t.created_at, v.name,
                           (SELECT MAX(l.timestamp) FROM ticket_status_log l WHERE l.ticket_id = t.ticket_id)
                    FROM   maintenance_tickets t
                    LEFT JOIN vendors v ON v.vendor_id = t.vendor_id
                    WHERE  t.tenant_id = %s
                      AND  (%s = '' OR t.ticket_id = %s)
                    ORDER BY (UPPER(t.status) IN ('CLOSED','RESOLVED','COMPLETED','CANCELLED')), t.created_at DESC
                    LIMIT 5
                    """,
                    (tenant_id, ticket_id or "", ticket_id or ""),
                )
                rows = await cur.fetchall()
        tickets = [
            {"ticket_id": r[0], "status": r[1], "assignment_status": r[2], "urgency": r[3],
             "category": r[4], "description": r[5], "created_at": str(r[6]), "vendor_name": r[7],
             "last_status_change": str(r[8]) if r[8] else None}
            for r in rows
        ]
        return json.dumps({"status": "success", "tenant_id": tenant_id, "tickets": tickets})
    except psycopg.Error as e:
        return json.dumps({"status": "error", "message": f"Database error: {str(e)}"})
    except Exception as e:
        return json.dumps({"status": "error", "message": f"Server error: {str(e)}"})


# ── Internal helper — log one assignment attempt row ──────────────────
async def _log_attempt(cur, ticket_id: str, vendor_id, strategy: str, result: str, reason: str) -> None:
    await cur.execute(
        """
        INSERT INTO assignment_attempts (ticket_id, vendor_id, strategy_used, result, reason)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (ticket_id, vendor_id, strategy, result, reason),
    )
    print(f"[ASSIGNMENT ATTEMPT] {strategy} -> {result} ({reason})", file=sys.stderr)


# ── Tool: assign_vendor ─────────────────────────────────────────────────
@mcp.tool()
async def assign_vendor(
    ticket_id:   str,
    category:    str,
    property_id: str,
    urgency:     str,
) -> str:
    """
    Rank vendors for a ticket and propose the best one (H3). Tiers, in order:

    1. CONTRACTED      contracted for this property, same category
    2. LOCATION_BASED  same category, serving this property or its city
    3. FALLBACK_POOL   a "general" vendor for the property/city, then the
                       on-call pool (category match before "general")
    4. EXHAUSTED       nothing eligible -> NEEDS_MANUAL_ASSIGNMENT

    Eligible = active, below capacity, and for emergencies accepts_emergency.
    Ranking lives in app/utils/vendor_ranking.py. Each tier writes an
    assignment_attempts row. Does NOT commit the assignment: call
    commit_assignment after human approval.
    """
    try:
        db_pool = await get_pool()
        async with db_pool.connection() as conn:
            async with conn.cursor() as cur:
                is_emergency = normalize_urgency(urgency, default=None) == URGENCY_EMERGENCY

                await cur.execute("SELECT city FROM properties WHERE property_id = %s", (property_id,))
                prop_row = await cur.fetchone()
                property_city = prop_row[0] if prop_row else None

                await cur.execute(
                    """
                    SELECT vendor_id, name, phone, category, service_area, is_contracted,
                           contracted_property_id, accepts_emergency, capacity, active_jobs, active
                    FROM   vendors
                    WHERE  active = TRUE
                    """
                )
                cols = [d.name for d in cur.description]
                vendors = [dict(zip(cols, r)) for r in await cur.fetchall()]

                tiers = rank_vendors(vendors, property_id=property_id, category=category,
                                     is_emergency=is_emergency, property_city=property_city)
                for tier in tiers:
                    best = tier.best
                    if best:
                        note = (f"{len(tier.candidates)} eligible candidate(s); "
                                f"{best['category']} vendor serving {best['service_area']}"
                                + (" (emergency)" if is_emergency else ""))
                        await _log_attempt(cur, ticket_id, best["vendor_id"], tier.tier, "MATCHED", note)
                        # the proposed vendor now waits for a coordinator's approval
                        await cur.execute(
                            "UPDATE maintenance_tickets SET assignment_status = 'PENDING_APPROVAL' "
                            "WHERE ticket_id = %s AND COALESCE(UPPER(assignment_status), 'UNASSIGNED') <> 'ASSIGNED'",
                            (ticket_id,),
                        )
                        await conn.commit()
                        return json.dumps({
                            "status": "matched", "strategy": tier.tier,
                            "vendor": {"vendor_id": best["vendor_id"], "name": best["name"],
                                       "phone": best["phone"], "category": best["category"]},
                        })
                    if tier.skipped:
                        v = tier.skipped[0]
                        await _log_attempt(cur, ticket_id, v["vendor_id"], tier.tier, "SKIPPED",
                                            f"{len(tier.skipped)} vendor(s) matched but not eligible: {v['skip_reason']}")
                    else:
                        await _log_attempt(cur, ticket_id, None, tier.tier, "NO_CANDIDATE",
                                            f"No {category} vendor for {property_id}"
                                            + (f" / {property_city.strip()}" if property_city else "")
                                            if tier.tier != "FALLBACK_POOL" else "No general or on-call pool vendor")

                await _log_attempt(cur, ticket_id, None, "EXHAUSTED", "NO_CANDIDATE",
                                    "All strategies exhausted, no vendor available")
                await cur.execute(
                    "UPDATE maintenance_tickets SET assignment_status = 'NEEDS_MANUAL_ASSIGNMENT' WHERE ticket_id = %s",
                    (ticket_id,),
                )
                await conn.commit()

                await cur.execute(
                    "SELECT strategy_used, result, reason, timestamp FROM assignment_attempts "
                    "WHERE ticket_id = %s ORDER BY timestamp ASC",
                    (ticket_id,),
                )
                history = [
                    {"strategy": r[0], "result": r[1], "reason": r[2], "timestamp": str(r[3])}
                    for r in await cur.fetchall()
                ]
                return json.dumps({
                    "status": "needs_manual_assignment",
                    "strategy": "EXHAUSTED",
                    "attempt_history": history,
                })

    except psycopg.Error as e:
        return json.dumps({"status": "error", "message": f"Database error: {str(e)}"})
    except Exception as e:
        return json.dumps({"status": "error", "message": f"Server error: {str(e)}"})


# ── Tool: commit_assignment ──────────────────────────────────────────────
@mcp.tool()
async def commit_assignment(
    ticket_id:   str,
    vendor_id:   str,
    approved_by: str = "human_coordinator",
) -> str:
    """
    Commit a vendor assignment AFTER human approval.
    Updates ticket status to ASSIGNED, increments vendor active_jobs, writes audit log.
    Only call this after the human has explicitly approved the proposed vendor.
    """
    try:
        db_pool = await get_pool()
        async with db_pool.connection() as conn:
            async with conn.cursor() as cur:

                await cur.execute(
                    "SELECT ticket_id, assignment_status FROM maintenance_tickets WHERE ticket_id = %s",
                    (ticket_id,),
                )
                ticket_row = await cur.fetchone()
                if not ticket_row:
                    return json.dumps({"status": "error", "message": f"Ticket {ticket_id} not found"})

                before_state = {"assignment_status": ticket_row[1]}

                await cur.execute(
                    "UPDATE maintenance_tickets SET vendor_id = %s, assignment_status = 'ASSIGNED' "
                    "WHERE ticket_id = %s",
                    (vendor_id, ticket_id),
                )
                await cur.execute(
                    "UPDATE vendors SET active_jobs = active_jobs + 1 WHERE vendor_id = %s",
                    (vendor_id,),
                )

                after_state = {"ticket_id": ticket_id, "vendor_id": vendor_id, "assignment_status": "ASSIGNED"}
                await _write_audit_log(
                    cur,
                    action="ASSIGN_VENDOR",
                    details=f"Ticket {ticket_id} assigned to vendor {vendor_id}, approved by {approved_by}",
                    actor=approved_by,
                    before_state=before_state,
                    after_state=after_state,
                )

                await conn.commit()

            return json.dumps({"status": "success", "ticket_id": ticket_id,
                                "vendor_id": vendor_id, "assignment_status": "ASSIGNED"})
    except psycopg.Error as e:
        return json.dumps({"status": "error", "message": f"Database error: {str(e)}"})
    except Exception as e:
        return json.dumps({"status": "error", "message": f"Server error: {str(e)}"})


@mcp.tool()
async def mark_needs_manual_assignment(ticket_id: str, reason: str, actor: str = "human_coordinator") -> str:
    """
    Flag a ticket for manual vendor assignment (the coordinator rejected the
    proposed vendor, or committing the assignment failed). Never downgrades a
    ticket that is already ASSIGNED. Writes an audit row.
    """
    try:
        db_pool = await get_pool()
        async with db_pool.connection() as conn:
            async with conn.cursor() as cur:
                await cur.execute(
                    "SELECT assignment_status FROM maintenance_tickets WHERE ticket_id = %s", (ticket_id,))
                row = await cur.fetchone()
                if not row:
                    return json.dumps({"status": "error", "message": f"Ticket {ticket_id} not found"})
                if str(row[0] or "").upper() == "ASSIGNED":
                    return json.dumps({"status": "unchanged", "assignment_status": "ASSIGNED"})
                await cur.execute(
                    "UPDATE maintenance_tickets SET assignment_status = 'NEEDS_MANUAL_ASSIGNMENT' "
                    "WHERE ticket_id = %s", (ticket_id,))
                await _write_audit_log(
                    cur,
                    action="NEEDS_MANUAL_ASSIGNMENT",
                    details=f"Ticket {ticket_id} needs manual vendor assignment: {reason}",
                    actor=actor,
                    before_state={"assignment_status": row[0]},
                    after_state={"assignment_status": "NEEDS_MANUAL_ASSIGNMENT"},
                )
                await conn.commit()
        return json.dumps({"status": "success", "assignment_status": "NEEDS_MANUAL_ASSIGNMENT"})
    except Exception as e:
        return json.dumps({"status": "error", "message": f"{type(e).__name__}: {e}"})


# ── Entry point ───────────────────────────────────────────────────────
if __name__ == "__main__":
    mcp.run(transport="stdio")
