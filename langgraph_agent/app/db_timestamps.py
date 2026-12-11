"""
Every timestamp leaves the backend timezone-aware, in UTC (P4-13).

Most tables use "timestamp without time zone", written on a GMT server, so
psycopg returned naive datetimes and the API sent "2026-12-11T10:04:01" with
no offset. A browser reads that as its own local time, so "x ago" was wrong
anywhere west or east of GMT. This loader makes psycopg return those values
as UTC-aware datetimes in every connection of the process (pools included);
JSON then carries "+00:00" / "Z". timestamptz columns are unchanged.

Installed once, on `import app` (app/__init__.py).
"""
from datetime import timezone

import psycopg
from psycopg.types.datetime import TimestampBinaryLoader, TimestampLoader


class UTCTimestampLoader(TimestampLoader):
    def load(self, data):
        value = super().load(data)
        return value.replace(tzinfo=timezone.utc)


class UTCTimestampBinaryLoader(TimestampBinaryLoader):
    def load(self, data):
        value = super().load(data)
        return value.replace(tzinfo=timezone.utc)


_installed = False


def install_utc_timestamps() -> None:
    global _installed
    if _installed:
        return
    psycopg.adapters.register_loader("timestamp", UTCTimestampLoader)
    psycopg.adapters.register_loader("timestamp", UTCTimestampBinaryLoader)
    _installed = True
