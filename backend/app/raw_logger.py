"""
Raw OpenSky API response logging to PostgreSQL.

This module provides:
- `log_raw_opensky_response(bounds, raw_response)` to insert a row per API call.

The design is intentionally simple and robust:
- Uses synchronous psycopg2 operations wrapped in try/except.
- Callers are expected to offload calls to a thread (e.g. `asyncio.to_thread`)
  so DB I/O does not block the event loop.
"""

from __future__ import annotations

import logging
import traceback
from typing import Any, Dict

from psycopg2.extras import Json

from app.db_connection import get_connection

logger = logging.getLogger(__name__)


def log_raw_opensky_response(
    bounds: Dict[str, float], raw_response: Dict[str, Any]
) -> None:
    """
    Insert a single raw OpenSky response row into `opensky_raw_logs`.

    Args:
        bounds: Dict with keys `lamin`, `lamax`, `lomin`, `lomax`.
        raw_response: Parsed JSON response from OpenSky (`dict`).
    """
    opensky_time = raw_response.get("time") if raw_response else None

    try:
        logger.debug("[DB Connection] Attempting to get database connection...")
        conn = get_connection()

        try:
            # Check connection status
            logger.debug(f"[DB Connection] Connection status - closed: {conn.closed}")

            with conn.cursor() as cur:
                logger.debug("[DB Insert] Cursor created, preparing data...")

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
                logger.debug(f"[DB Insert] Row count affected: {cur.rowcount}")

            logger.debug("[DB Transaction] Committing transaction...")
            conn.commit()
        except Exception as inner_exc:  # noqa: BLE001
            logger.error(
                f"[DB Transaction] Error during INSERT or commit: {inner_exc}",
                exc_info=True,
            )
            # Rollback on error before closing
            logger.debug("[DB Transaction] Attempting to rollback transaction...")
            try:
                conn.rollback()
            except Exception as rollback_exc:  # noqa: BLE001
                logger.error(
                    f"[DB Transaction] Failed to rollback transaction: {rollback_exc}",
                    exc_info=True,
                )
            raise inner_exc
        finally:
            logger.debug("[DB Connection] Closing database connection...")
            try:
                conn.close()
                logger.debug("[DB Connection] Database connection closed successfully")
            except Exception as close_exc:  # noqa: BLE001
                logger.error(
                    f"[DB Connection] Error closing connection: {close_exc}",
                    exc_info=True,
                )
    except Exception as exc:  # noqa: BLE001
        # Logging failures should never break the real-time pipeline.
        logger.error(
            f"[DB Insert] Failed to insert raw OpenSky response: {exc}",
            exc_info=True,
            extra={
                "exception_type": type(exc).__name__,
                "exception_message": str(exc),
                "bounds": bounds,
                "opensky_time": opensky_time,
                "raw_response_keys": list(raw_response.keys())
                if isinstance(raw_response, dict)
                else None,
            },
        )
        logger.debug(f"[DB Insert] Full traceback:\n{traceback.format_exc()}")
