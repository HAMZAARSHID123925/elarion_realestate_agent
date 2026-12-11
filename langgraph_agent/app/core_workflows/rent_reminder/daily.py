"""
In-process daily rent scan (replaces the old AutomatedRentScheduler).

OFF unless RENT_SCHEDULER_ENABLED=1: the scan messages real tenants, and
running the scheduler in production is planned for Phase 10. When on, it runs
job `rent_reminder_scan` (app.jobs.runner: lock, retries, job history) once a
day at RENT_SCHEDULER_TIME (default 08:00) in RENT_SCHEDULER_TZ (default
Asia/Karachi). The scan itself is idempotent, so a restart cannot double-send.
"""
from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta
from typing import Optional
from zoneinfo import ZoneInfo

logger = logging.getLogger(__name__)


def enabled() -> bool:
    return os.getenv("RENT_SCHEDULER_ENABLED", "").strip().lower() in ("1", "true", "yes", "on")


def seconds_until_next_run(now: datetime, at: str = "08:00") -> float:
    h, m = (int(x) for x in at.split(":"))
    target = now.replace(hour=h, minute=m, second=0, microsecond=0)
    if target <= now:
        target += timedelta(days=1)
    return (target - now).total_seconds()


class RentScanScheduler:
    def __init__(self):
        self._task: Optional[asyncio.Task] = None

    async def _loop(self):
        from app.jobs.registry import JOB_REGISTRY
        from app.jobs.runner import job_runner
        tz = ZoneInfo(os.getenv("RENT_SCHEDULER_TZ", "Asia/Karachi"))
        at = os.getenv("RENT_SCHEDULER_TIME", "08:00")
        job = JOB_REGISTRY["rent_reminder_scan"]
        while True:
            delay = seconds_until_next_run(datetime.now(tz), at)
            logger.info("[rent] next daily scan in %.0f s (%s %s)", delay, at, tz.key)
            await asyncio.sleep(delay)
            try:
                result = await job_runner.execute_job(job["job_name"], job["handler"], job["max_retries"])
                logger.info("[rent] daily scan: %s", result.get("status"))
            except Exception:
                logger.exception("[rent] daily scan failed")

    def start(self) -> bool:
        if not enabled():
            logger.info("[rent] daily rent scan is off (set RENT_SCHEDULER_ENABLED=1 to run it in this process)")
            return False
        if self._task is None:
            self._task = asyncio.create_task(self._loop())
        return True

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None


rent_scheduler = RentScanScheduler()
