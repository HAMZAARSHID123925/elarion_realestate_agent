"""
Vendor ranking for maintenance tickets (H3).

Replaces the exact `service_area = property_id` filter, which matched nothing
outside P-100. Candidates are ranked in tiers; the first tier with an eligible
vendor wins.

1. CONTRACTED      vendor contracted for this property, same category.
2. LOCATION_BASED  same category, serving this property or its city
                   (a property match ranks before a city match).
3. FALLBACK_POOL   general pool: a "general" vendor serving this property or
                   city, then the on-call pool (service_area FALLBACK_POOL),
                   preferring the ticket's category over "general".

Eligible = active, below capacity, and (for emergencies) accepts emergencies.
Inside a tier, fewer active jobs ranks first.

Pure functions only: mcp_server.assign_vendor loads the rows and writes the
assignment_attempts audit trail.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

GENERAL = "general"
POOL_AREAS = {"FALLBACK_POOL", "GENERAL_POOL"}
TIERS = ("CONTRACTED", "LOCATION_BASED", "FALLBACK_POOL")


def _norm(value: Any) -> str:
    return str(value or "").strip().lower()


@dataclass
class TierResult:
    tier: str
    candidates: List[Dict[str, Any]] = field(default_factory=list)   # eligible, best first
    skipped: List[Dict[str, Any]] = field(default_factory=list)      # matched the tier but not eligible

    @property
    def best(self) -> Optional[Dict[str, Any]]:
        return self.candidates[0] if self.candidates else None


def ineligible_reason(vendor: Dict[str, Any], is_emergency: bool) -> Optional[str]:
    if not vendor.get("active", True):
        return "inactive"
    if int(vendor.get("active_jobs") or 0) >= int(vendor.get("capacity") or 0):
        return "at capacity"
    if is_emergency and not vendor.get("accepts_emergency"):
        return "does not take emergency jobs"
    return None


def rank_vendors(
    vendors: List[Dict[str, Any]],
    *,
    property_id: str,
    category: str,
    is_emergency: bool,
    property_city: Optional[str] = None,
) -> List[TierResult]:
    """Return one TierResult per tier, in order. Each vendor appears in its best tier only."""
    cat = _norm(category) or GENERAL
    prop = _norm(property_id)
    city = _norm(property_city)
    used: set = set()
    results: List[TierResult] = []

    def serves(v: Dict[str, Any]) -> int:
        """0 = serves this property, 1 = serves its city, -1 = neither."""
        area = _norm(v.get("service_area"))
        if prop and area == prop:
            return 0
        if city and area == city:
            return 1
        return -1

    def tier_members(tier: str) -> List[tuple]:
        members = []
        for v in vendors:
            if v.get("vendor_id") in used:
                continue
            vcat = _norm(v.get("category"))
            if tier == "CONTRACTED":
                if v.get("is_contracted") and _norm(v.get("contracted_property_id")) == prop and vcat == cat:
                    members.append(((0,), v))
            elif tier == "LOCATION_BASED":
                s = serves(v)
                if vcat == cat and s >= 0:
                    members.append(((s,), v))
            else:  # FALLBACK_POOL
                s = serves(v)
                in_pool = _norm(v.get("service_area")).upper() in POOL_AREAS
                if vcat == GENERAL and s >= 0:
                    members.append(((0, s), v))
                elif in_pool and vcat in (cat, GENERAL):
                    members.append(((1, 0 if vcat == cat else 1), v))
        return members

    for tier in TIERS:
        result = TierResult(tier)
        members = tier_members(tier)
        members.sort(key=lambda m: (m[0], int(m[1].get("active_jobs") or 0), str(m[1].get("vendor_id"))))
        for _key, v in members:
            used.add(v.get("vendor_id"))
            reason = ineligible_reason(v, is_emergency)
            if reason:
                result.skipped.append({**v, "skip_reason": reason})
            else:
                result.candidates.append(v)
        results.append(result)
    return results
