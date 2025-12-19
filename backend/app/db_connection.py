"""
Database connection and schema management.

This module provides:
- `get_connection()` to create database connections
- `table_exists()` to check if a table exists
- `create_schema()` to ensure the database schema exists
"""
from __future__ import annotations

import logging
import traceback

import psycopg2

from app.config import settings

logger = logging.getLogger(__name__)


def get_connection() -> psycopg2.connection:
    """
    Create and return a database connection.

    Uses DATABASE_URL from settings.
    Includes a connection timeout to prevent hanging on slow/unreachable databases.

    Returns:
        psycopg2 connection object

    Raises:
        psycopg2.OperationalError: If connection fails or times out
    """
    # Add connection timeout to prevent hanging (5 seconds)
    # This is especially important for Supabase connections that might have network issues
    database_url_preview = (
        (
            settings.database_url[:50] + "..."
            if len(settings.database_url) > 50
            else settings.database_url
        )
        if settings.database_url
        else None
    )

    try:
        conn = psycopg2.connect(settings.database_url, connect_timeout=5)
        return conn
    except Exception as exc:  # noqa: BLE001
        logger.error(
            f"[DB Connection] Failed to establish database connection: {exc}",
            exc_info=True,
            extra={
                "exception_type": type(exc).__name__,
                "exception_message": str(exc),
                "database_url_preview": database_url_preview,
                "connect_timeout": 5,
            },
        )
        logger.debug(f"[DB Connection] Full traceback:\n{traceback.format_exc()}")
        raise


def table_exists(table_name: str) -> bool:
    """
    Check if a table exists in the database.

    Args:
        table_name: Name of the table to check

    Returns:
        True if table exists, False otherwise.
        Returns False if connection fails (non-blocking).
    """
    logger.debug(f"[DB Schema] Checking if table '{table_name}' exists...")
    try:
        conn = get_connection()
        conn.autocommit = True
        logger.debug("[DB Schema] Connection autocommit set to True for table check")
        try:
            with conn.cursor() as cur:
                logger.debug(
                    f"[DB Schema] Executing table existence query for '{table_name}'..."
                )
                cur.execute(
                    """
                    SELECT EXISTS (
                        SELECT FROM information_schema.tables
                        WHERE table_schema = 'public'
                        AND table_name = %s
                    );
                    """,
                    (table_name,),
                )
                result = cur.fetchone()
                exists = result[0] if result else False
                return exists
        finally:
            logger.debug("[DB Schema] Closing connection after table check...")
            conn.close()
    except Exception as exc:  # noqa: BLE001
        # Don't raise - return False so server can start even if DB is unreachable
        logger.warning(
            f"[DB Schema] Failed to check if table '{table_name}' exists (non-blocking): {exc}",
            exc_info=True,
            extra={
                "table_name": table_name,
                "exception_type": type(exc).__name__,
                "exception_message": str(exc),
            },
        )
        logger.debug(f"[DB Schema] Full traceback:\n{traceback.format_exc()}")
        return False


def create_schema() -> None:
    """
    Ensure the opensky_raw_logs table and indexes exist.

    This is safe to call multiple times on startup.
    Uses get_connection() internally.
    """
    try:
        # First check if table exists - quick check that doesn't require creating it
        logger.debug("[DB Schema] Checking if opensky_raw_logs table exists...")
        if table_exists("opensky_raw_logs"):
            return

        # Table doesn't exist, create it
        conn = get_connection()
        logger.debug(
            "[DB Schema] Setting connection autocommit to True for schema creation..."
        )
        conn.autocommit = True
        try:
            with conn.cursor() as cur:
                logger.debug("[DB Schema] Executing CREATE TABLE statement...")
                cur.execute(
                    """
                    CREATE TABLE opensky_raw_logs (
                        id BIGSERIAL PRIMARY KEY,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        opensky_time BIGINT,
                        lamin DOUBLE PRECISION,
                        lamax DOUBLE PRECISION,
                        lomin DOUBLE PRECISION,
                        lomax DOUBLE PRECISION,
                        raw_json JSONB NOT NULL
                    );

                    CREATE INDEX idx_opensky_raw_logs_created_at
                        ON opensky_raw_logs (created_at);

                    CREATE INDEX idx_opensky_raw_logs_opensky_time
                        ON opensky_raw_logs (opensky_time);
                    """
                )
        finally:
            logger.debug("[DB Schema] Closing connection after schema creation...")
            conn.close()
            logger.debug("[DB Schema] Connection closed after schema creation")
    except Exception as exc:  # noqa: BLE001
        # Failing to initialize logging storage should not bring the app down.
        logger.error(
            f"[DB Schema] Failed to initialize database schema: {exc}",
            exc_info=True,
            extra={
                "exception_type": type(exc).__name__,
                "exception_message": str(exc),
            },
        )
        logger.debug(f"[DB Schema] Full traceback:\n{traceback.format_exc()}")
