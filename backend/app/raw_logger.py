"""
Raw OpenSky API response logging to PostgreSQL.

This module provides:
- `init_db()` to ensure the `opensky_raw_logs` table (and indexes) exist.
- `log_raw_opensky_response(bounds, raw_response)` to insert a row per API call.

The design is intentionally simple and robust:
- Uses synchronous psycopg2 operations wrapped in try/except.
- Callers are expected to offload calls to a thread (e.g. `asyncio.to_thread`)
  so DB I/O does not block the event loop.
"""

from __future__ import annotations

import os
from typing import Any, Dict

import psycopg2
from psycopg2.extras import Json


def _get_db_params() -> Dict[str, Any]:
    """
    Read DB connection parameters from environment variables, with sensible defaults
    for local development (matching docker-compose.yml).
    """
    return {
        "host": os.getenv("DB_HOST", "postgres"),
        "port": int(os.getenv("DB_PORT", "5432")),
        "dbname": os.getenv("DB_NAME", "opensky_logs"),
        "user": os.getenv("DB_USER", "opensky"),
        "password": os.getenv("DB_PASSWORD", "opensky_password"),
    }


def init_db() -> None:
    """
    Ensure the `opensky_raw_logs` table and basic indexes exist.

    This is safe to call multiple times on startup.
    """
    try:
        conn = psycopg2.connect(**_get_db_params())
        conn.autocommit = True
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    CREATE TABLE IF NOT EXISTS opensky_raw_logs (
                        id BIGSERIAL PRIMARY KEY,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                        opensky_time BIGINT,
                        lamin DOUBLE PRECISION,
                        lamax DOUBLE PRECISION,
                        lomin DOUBLE PRECISION,
                        lomax DOUBLE PRECISION,
                        raw_json JSONB NOT NULL
                    );

                    CREATE INDEX IF NOT EXISTS idx_opensky_raw_logs_created_at
                        ON opensky_raw_logs (created_at);

                    CREATE INDEX IF NOT EXISTS idx_opensky_raw_logs_opensky_time
                        ON opensky_raw_logs (opensky_time);
                    """
                )
        finally:
            conn.close()
    except Exception as exc:  # noqa: BLE001
        # Failing to initialize logging storage should not bring the app down.
        print(f"[RawLogger] Failed to initialize database schema: {exc}")


def log_raw_opensky_response(
    bounds: Dict[str, float], raw_response: Dict[str, Any]
) -> None:
    """
    Insert a single raw OpenSky response row into `opensky_raw_logs`.

    Args:
        bounds: Dict with keys `lamin`, `lamax`, `lomin`, `lomax`.
        raw_response: Parsed JSON response from OpenSky (`dict`).
    """
    try:
        conn = psycopg2.connect(**_get_db_params())
        try:
            with conn.cursor() as cur:
                opensky_time = raw_response.get("time")
                lamin = (
                    float(bounds.get("lamin"))
                    if bounds.get("lamin") is not None
                    else None
                )
                lamax = (
                    float(bounds.get("lamax"))
                    if bounds.get("lamax") is not None
                    else None
                )
                lomin = (
                    float(bounds.get("lomin"))
                    if bounds.get("lomin") is not None
                    else None
                )
                lomax = (
                    float(bounds.get("lomax"))
                    if bounds.get("lomax") is not None
                    else None
                )

                cur.execute(
                    """
                    INSERT INTO opensky_raw_logs (
                        opensky_time,
                        lamin,
                        lamax,
                        lomin,
                        lomax,
                        raw_json
                    )
                    VALUES (%s, %s, %s, %s, %s, %s);
                    """,
                    (
                        opensky_time,
                        lamin,
                        lamax,
                        lomin,
                        lomax,
                        Json(raw_response),
                    ),
                )
            conn.commit()
        finally:
            conn.close()
    except Exception as exc:  # noqa: BLE001
        # Logging failures should never break the real-time pipeline.
        print(f"[RawLogger] Failed to insert raw OpenSky response: {exc}")
