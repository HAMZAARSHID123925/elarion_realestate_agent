import os
import logging
from typing import Optional, Dict, Any
import psycopg
from psycopg.rows import dict_row

logger = logging.getLogger(__name__)

def get_db_url() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL environment variable is not set")
    return url

class UserRepository:
    """Repository for managing dashboard user credentials and identity."""

    def __init__(self, db_url: Optional[str] = None):
        self._db_url = db_url

    def _url(self) -> str:
        return self._db_url or get_db_url()

    async def get_user_by_email(self, email: str) -> Optional[Dict[str, Any]]:
        query = """
        SELECT user_id, email, name, password_hash, role, active, created_at, updated_at
        FROM users
        WHERE lower(email) = lower(%s)
        """
        try:
            db_url = self._url()
            async with await psycopg.AsyncConnection.connect(db_url) as conn:
                async with conn.cursor(row_factory=dict_row) as cur:
                    await cur.execute(query, (email,))
                    row = await cur.fetchone()
                    return dict(row) if row else None
        except Exception as e:
            logger.error(f"Error fetching user by email: {e}")
            return None

    async def get_user_by_id(self, user_id: str) -> Optional[Dict[str, Any]]:
        query = """
        SELECT user_id, email, name, password_hash, role, active, created_at, updated_at
        FROM users
        WHERE user_id = %s
        """
        try:
            db_url = self._url()
            async with await psycopg.AsyncConnection.connect(db_url) as conn:
                async with conn.cursor(row_factory=dict_row) as cur:
                    await cur.execute(query, (user_id,))
                    row = await cur.fetchone()
                    return dict(row) if row else None
        except Exception as e:
            logger.error(f"Error fetching user by id: {e}")
            return None

    async def _execute(self, query: str, params: tuple) -> int:
        async with await psycopg.AsyncConnection.connect(self._url()) as conn:
            cur = await conn.execute(query, params)
            await conn.commit()
            return cur.rowcount

    async def record_login(self, user_id: str) -> None:
        try:
            await self._execute("UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE user_id = %s", (user_id,))
        except Exception as e:  # never blocks a login
            logger.warning(f"Could not record login time for {user_id}: {e}")

    async def update_password(self, user_id: str, password_hash: str) -> bool:
        return await self._execute(
            "UPDATE users SET password_hash = %s, updated_at = CURRENT_TIMESTAMP WHERE user_id = %s",
            (password_hash, user_id)) == 1

    async def upsert_user(self, user_id: str, email: str, name: str, role: str, password_hash: str) -> None:
        """Create the user, or reset role/name/password of the one with this email."""
        await self._execute(
            """INSERT INTO users (user_id, email, name, password_hash, role, active)
               VALUES (%s, %s, %s, %s, %s, TRUE)
               ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role,
                   password_hash = EXCLUDED.password_hash, active = TRUE, updated_at = CURRENT_TIMESTAMP""",
            (user_id, email, name, password_hash, role))

user_repository = UserRepository()
