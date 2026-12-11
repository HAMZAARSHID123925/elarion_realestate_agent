"""Elarion backend application package."""
from app.db_timestamps import install_utc_timestamps

install_utc_timestamps()  # P4-13: DB timestamps load as UTC-aware datetimes
