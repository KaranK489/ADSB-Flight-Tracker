"""
FastAPI backend for ADS-B tracking and collision warning system.

This module provides:
- REST API endpoints for DB-backed aircraft data (latest + history)
- Collision detection endpoint
- Optional OpenSky-backed WebSocket streaming endpoint (legacy)
"""

import os
import asyncio
import logging
from typing import List, Optional, Any, Dict

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.opensky_client import OpenSkyClient
from app.raw_logger import log_raw_opensky_response
from app.db_connection import create_schema, get_connection  # MUST exist
from app.aircraft_parser import parse_opensky_response
from app.collision_detection import detect_collisions

try:
    # psycopg2 is already in your project; RealDictCursor makes dict rows easy
    import psycopg2
    from psycopg2.extras import RealDictCursor
except Exception:
    psycopg2 = None
    RealDictCursor = None


# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)

logger = logging.getLogger("adsb-backend")


def get_database_url() -> str:
    """
    Prefer DATABASE_URL. Fall back to PG_DSN.
    """
    database_url = os.getenv("DATABASE_URL") or os.getenv("PG_DSN")
    if not database_url:
        raise RuntimeError("Set DATABASE_URL or PG_DSN (postgresql://user:pass@host:port/dbname)")
    return database_url


def connect_db():
    return psycopg2.connect(get_database_url(), connect_timeout=5)


def init_schema() -> None:
    """
    Ensure the aircraft_latest table exists (minimal schema used by the app).
    """
    ddl = """
    CREATE TABLE IF NOT EXISTS aircraft_latest (
      icao24 TEXT PRIMARY KEY,
      callsign TEXT,
      last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      lat DOUBLE PRECISION,
      lon DOUBLE PRECISION,
      alt_m DOUBLE PRECISION,
      ground_speed_mps DOUBLE PRECISION,
      track_deg DOUBLE PRECISION,
      vertical_rate_mps DOUBLE PRECISION,
      source TEXT
    );
    CREATE INDEX IF NOT EXISTS aircraft_latest_last_seen_idx
      ON aircraft_latest (last_seen DESC);
    """
    with connect_db() as conn:
        with conn.cursor() as cursor:
            cursor.execute(ddl)
        conn.commit()


# -------------------- FastAPI app --------------------

app = FastAPI(
    title="ADS-B Tracking Backend",
    description="Backend API for aircraft tracking and collision detection (DB-backed).",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3000",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Legacy OpenSky client (used only by /ws/aircraft)
opensky_client = OpenSkyClient(
    max_requests_per_second=5,
    max_requests_per_minute=50,
)


@app.on_event("startup")
async def startup_event() -> None:
    """
    Startup hook to initialize DB schema (non-blocking).
    """
    async def init_db():
        try:
            await asyncio.to_thread(create_schema)
            logger.info("[Startup] DB schema check complete")
        except Exception as exc:
            logger.error("[Startup] Failed to initialize DB schema", exc_info=True)

    asyncio.create_task(init_db())


@app.get("/")
async def root():
    return {"message": "ads-b tracking and collision warning backend"}


@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "ads-b-backend"}


# ----------------------------
# DB-backed aircraft endpoints
# ----------------------------

def _require_psycopg2():
    if psycopg2 is None or RealDictCursor is None:
        raise HTTPException(
            status_code=500,
            detail="psycopg2/RealDictCursor not available in runtime image",
        )


def _fetch_live_from_db(seconds: int) -> List[Dict[str, Any]]:
    """
    Returns rows from aircraft_latest updated within the last `seconds`.
    """
    _require_psycopg2()

    # Clamp to sane values (avoid someone asking for 999999999 seconds)
    seconds = max(1, min(int(seconds), 3600))

    sql = """
        SELECT
            icao24,
            callsign,
            last_seen,
            lat,
            lon,
            alt_m,
            ground_speed_mps,
            track_deg,
            vertical_rate_mps,
            source
        FROM aircraft_latest
        WHERE last_seen >= (NOW() AT TIME ZONE 'utc') - (%s * INTERVAL '1 second')
        ORDER BY last_seen DESC
        LIMIT 1000;
    """

    conn = None
    try:
        conn = get_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (seconds,))
            rows = cur.fetchall()
            # RealDictCursor already returns dicts
            return list(rows)
    except Exception as exc:
        logger.error("[/api/aircraft/live] DB query failed", exc_info=True)
        raise HTTPException(status_code=500, detail=f"DB error: {exc}")
    finally:
        if conn:
            conn.close()


def _fetch_history_from_db(icao24: str, minutes: int) -> List[Dict[str, Any]]:
    """
    Returns rows from aircraft_history for a given icao24 over last `minutes`.
    """
    _require_psycopg2()

    if not icao24:
        raise HTTPException(status_code=400, detail="icao24 is required")

    minutes = max(1, min(int(minutes), 24 * 60))  # clamp 1..1440

    # If your history table/columns differ, edit THIS query.
    sql = """
        SELECT
            icao24,
            callsign,
            last_seen,
            lat,
            lon,
            alt_m,
            ground_speed_mps,
            track_deg,
            vertical_rate_mps,
            source
        FROM aircraft_history
        WHERE icao24 = %s
          AND last_seen >= (NOW() AT TIME ZONE 'utc') - (%s * INTERVAL '1 minute')
        ORDER BY last_seen ASC
        LIMIT 20000;
    """

    conn = None
    try:
        conn = get_connection()
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, (icao24, minutes))
            rows = cur.fetchall()
            return list(rows)
    except Exception as exc:
        logger.error("[/api/aircraft/history] DB query failed", exc_info=True)
        raise HTTPException(status_code=500, detail=f"DB error: {exc}")
    finally:
        if conn:
            conn.close()


@app.get("/api/aircraft/live")
async def aircraft_live(seconds: int = 15):
    """
    Returns latest aircraft snapshot rows from Postgres.
    """
    return _fetch_live_from_db(seconds)


@app.get("/api/aircraft/history")
async def aircraft_history(icao24: str, minutes: int = 120):
    """
    Returns aircraft track history from Postgres.
    """
    return _fetch_history_from_db(icao24, minutes)


# ----------------------------
# Collision detection endpoint
# ----------------------------

class CollisionSettings(BaseModel):
    maxHorizontalSeparation: float
    maxVerticalSeparation: float
    predictionHorizon: float
    coneHalfAngle: float
    distanceSensitivity: float
    timeSensitivity: float


class Position(BaseModel):
    latitude: float
    longitude: float
    altitude: float


class AircraftRequest(BaseModel):
    icao24: str
    callsign: str
    position: Position
    velocity: float
    heading: float
    verticalRate: float
    onGround: bool
    lastContact: float
    type: str
    category: int


class DetectCollisionsRequest(BaseModel):
    aircraft: List[AircraftRequest]
    settings: CollisionSettings


@app.post("/api/detect-collisions")
async def detect_collisions_endpoint(request: DetectCollisionsRequest):
    try:
        aircraft_dicts = [ac.dict() for ac in request.aircraft]
        settings_dict = request.settings.dict()
        warnings = detect_collisions(aircraft_dicts, settings_dict)
        return {"warnings": warnings}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Collision detection error: {str(exc)}")


# ----------------------------
# Legacy OpenSky WebSocket feed
# ----------------------------

@app.websocket("/ws/aircraft")
async def websocket_aircraft(websocket: WebSocket):
    await websocket.accept()

    bounds = {
        "lamin": 41.0,
        "lamax": 43.0,
        "lomin": -88.5,
        "lomax": -86.5,
    }

    update_interval_seconds = 5.0

    async def receiver():
        nonlocal bounds
        while True:
            msg = await websocket.receive_json()
            if not isinstance(msg, dict):
                continue

            if msg.get("type") == "set_bounds":
                raw_bounds = msg.get("bounds") or {}
                try:
                    lamin = float(raw_bounds.get("minLat", bounds["lamin"]))
                    lamax = float(raw_bounds.get("maxLat", bounds["lamax"]))
                    lomin = float(raw_bounds.get("minLon", bounds["lomin"]))
                    lomax = float(raw_bounds.get("maxLon", bounds["lomax"]))
                except (TypeError, ValueError):
                    continue

                lamin = max(-90.0, min(90.0, lamin))
                lamax = max(-90.0, min(90.0, lamax))
                lomin = max(-180.0, min(180.0, lomin))
                lomax = max(-180.0, min(180.0, lomax))

                bounds = {"lamin": lamin, "lamax": lamax, "lomin": lomin, "lomax": lomax}

    async def sender():
        while True:
            try:
                raw_response = opensky_client.fetch_states(
                    bounds["lamin"],
                    bounds["lamax"],
                    bounds["lomin"],
                    bounds["lomax"],
                )

                try:
                    await asyncio.to_thread(
                        log_raw_opensky_response,
                        bounds=bounds,
                        raw_response=raw_response,
                    )
                except Exception:
                    logger.error("[WebSocket] Error logging OpenSky response", exc_info=True)

                parsed = parse_opensky_response(raw_response)

                await websocket.send_json(
                    {"type": "snapshot", "time": None, "aircraft": rows}
                )
            except Exception:
                logger.error("[WebSocket] Error fetching/sending aircraft data", exc_info=True)
                await websocket.send_json(
                    {"type": "error", "message": "Failed to fetch aircraft data from backend."}
                )
                await asyncio.sleep(update_interval_seconds)
                continue

            await asyncio.sleep(update_interval_seconds)

    try:
        await asyncio.gather(receiver(), sender())
    except WebSocketDisconnect:
        logger.info("[WebSocket] Client disconnected from /ws/aircraft")