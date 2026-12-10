# Background job worker (scheduler)

Recurring jobs run in a **separate worker process**, not in the API server.

| Job | Cadence | What it does |
|---|---|---|
| `maintenance_sla_monitor` | hourly | Alerts the team (`TEAM_ALERT_WEBHOOK_URL`) about OPEN tickets with no committed vendor: emergency/high after 1 h, others after 24 h. Includes `NEEDS_MANUAL_ASSIGNMENT` tickets. Each ticket is alerted once per SLA level (`maintenance_tickets.escalation_level`, migration 006) |
| `rent_reminder_scan` | daily | Rent reminders |
| `lease_expiry_scan` | daily | Lease expiry events |
| `renewal_reminder_scan` | daily | Renewal reminder messages |

Jobs are registered in `langgraph_agent/app/jobs/registry.py`; cadences are in `app/jobs/scheduler.py` (`JOB_INTERVALS_SECONDS`). Every run goes through `app/jobs/runner.py` (retries, dead-letter alert on repeated failure).

## Before the first run
Migration `database/migrations/006_add_maintenance_escalation_tracking.sql` must be applied to the database the worker uses.
- **Dev branch:** applied 2026-12-10.
- **Main:** not applied yet; it needs approval.

Without it the SLA job fails with `column "last_escalated_at" does not exist`.

## Start the worker
From `langgraph_agent/`, with the same environment as the API server (`DATABASE_URL`, `TEAM_ALERT_WEBHOOK_URL`, WhatsApp/Resend keys):

```
python -m app.jobs.scheduler
```

The worker loads `.env` from the working directory (variables already set in the environment win). It checks for due jobs every `SCHEDULER_POLL_INTERVAL_SECONDS` (default 60). Each job runs once at start-up, then on its cadence. Stop it with Ctrl+C or SIGTERM.

Run exactly **one** worker per database. A second worker would run every job twice.

**Keep `ENABLE_BACKGROUND_SCHEDULER=false` on the API server.** When it is true, the API process starts its own scheduler. Then every API replica, plus the worker, runs the jobs.

## Run one job now (checks, or an external cron)

```
python -m app.jobs.scheduler --run-once maintenance_sla_monitor
```

This runs that job a single time and exits. Use it to check a deployment. Or schedule it from cron / Windows Task Scheduler / a platform cron instead of the long-running worker.

## Hosting
- **Render / Railway / Fly:** add a *Background Worker* service. Use the same repo and environment group as the API, root `langgraph_agent`, start command `python -m app.jobs.scheduler`.
- **Windows (dev machine):** run the command above in its own terminal, or create a Task Scheduler task that runs `--run-once maintenance_sla_monitor` every hour.
- **systemd:** `ExecStart=/path/to/venv/bin/python -m app.jobs.scheduler`, `WorkingDirectory=/path/to/langgraph_agent`, `Restart=always`.
