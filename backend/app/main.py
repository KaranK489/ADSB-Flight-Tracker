"""
FastAPI backend for ADS-B tracking and collision warning system.

This module provides REST API endpoints for fetching and serving aircraft data
from the OpenSky Network API.
"""

import asyncio
import logging

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from pydantic import BaseModel
from typing import List
from app.opensky_client import OpenSkyClient  # noqa: E402
from app.raw_logger import log_raw_opensky_response  # noqa: E402
from app.db_connection import create_schema  # noqa: E402
from app.aircraft_parser import parse_opensky_response  # noqa: E402
from app.collision_detection import detect_collisions  # noqa: E402

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)

# Initialize FastAPI app
app = FastAPI(
    title="ADS-B Tracking Backend",
    description="Backend API for real-time aircraft tracking and collision detection",
)

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

opensky_client = OpenSkyClient(
    max_requests_per_second=5,
    max_requests_per_minute=50,
)


@app.on_event("startup")
async def startup_event() -> None:
    """
    FastAPI startup hook to initialize the raw logging database schema.

    This runs asynchronously in the background and does not block server startup.
    """
    async def init_db():
        try:
            # Run schema creation in a thread pool to avoid blocking
            await asyncio.to_thread(create_schema)
        except Exception as exc:  # noqa: BLE001
            logging.error(f"[Startup] Failed to initialize raw logging database: {exc}", exc_info=True)

    # Start as background task - don't block server startup
    asyncio.create_task(init_db())


@app.get("/")
async def root():
    return {"message": "ads-b tracking and collision warning backend"}


@app.get("/health")
async def health_check():
    """
    Lightweight health check endpoint that responds immediately.
    
    This endpoint does not check database connectivity to ensure fast response times.
    """
    return {"status": "healthy", "service": "ads-b-backend"}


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
    """
    Detect potential collisions between aircraft.
    
    This endpoint runs the collision detection algorithm on the backend.
    """
    try:
        # Convert Pydantic models to dictionaries
        aircraft_dicts = [ac.dict() for ac in request.aircraft]
        settings_dict = request.settings.dict()
        
        # Run collision detection
        warnings = detect_collisions(aircraft_dicts, settings_dict)
        
        return {"warnings": warnings}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Collision detection error: {str(exc)}")


@app.websocket("/ws/aircraft")
async def websocket_aircraft(websocket: WebSocket):
    """
    WebSocket endpoint that streams aircraft data snapshots to clients.

    Clients can update the geographic bounds by sending JSON messages:
      {
        "type": "set_bounds",
        "bounds": {
          "minLat": float,
          "maxLat": float,
          "minLon": float,
          "maxLon": float
        }
      }
    """
    await websocket.accept()

    # Default bounds (Chicago area - matches REST defaults)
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
                    # Ignore malformed bounds message
                    continue

                # Basic validation/clamping
                lamin = max(-90.0, min(90.0, lamin))
                lamax = max(-90.0, min(90.0, lamax))
                lomin = max(-180.0, min(180.0, lomin))
                lomax = max(-180.0, min(180.0, lomax))

                bounds = {
                    "lamin": lamin,
                    "lamax": lamax,
                    "lomin": lomin,
                    "lomax": lomax,
                }

    async def sender():
        while True:
            try:
                raw_response = opensky_client.fetch_states(
                    bounds["lamin"],
                    bounds["lamax"],
                    bounds["lomin"],
                    bounds["lomax"],
                )

                # Fire-and-forget logging of the raw OpenSky response to PostgreSQL.
                logging.debug(
                    f"[WebSocket] Initiating database logging: "
                    f"bounds={bounds}, "
                    f"raw_response_time={raw_response.get('time') if isinstance(raw_response, dict) else None}, "
                    f"raw_response_keys={list(raw_response.keys()) if isinstance(raw_response, dict) else 'not_dict'}"
                )
                try:
                    logging.info("[WebSocket] Calling log_raw_opensky_response in thread pool...")
                    await asyncio.to_thread(
                        log_raw_opensky_response,
                        bounds=bounds,
                        raw_response=raw_response,
                    )
                    logging.debug("[WebSocket] Database logging call completed successfully")
                except Exception as log_exc:  # noqa: BLE001
                    logging.error(
                        f"[WebSocket] Error logging raw OpenSky response: {log_exc}",
                        exc_info=True,
                        extra={
                            "exception_type": type(log_exc).__name__,
                            "exception_message": str(log_exc),
                            "bounds": bounds,
                        }
                    )

                parsed = parse_opensky_response(raw_response)

                await websocket.send_json(
                    {
                        "type": "snapshot",
                        "time": parsed.get("time"),
                        "aircraft": parsed.get("aircraft", []),
                    }
                )
            except Exception as exc:
                # Log server-side and attempt to notify the client
                logging.error(f"[WebSocket] Error fetching or sending aircraft data: {exc}", exc_info=True)
                await websocket.send_json(
                    {
                        "type": "error",
                        "message": "Failed to fetch aircraft data from backend.",
                    }
                )
                # Back off slightly before next attempt
                await asyncio.sleep(update_interval_seconds)
                continue

            await asyncio.sleep(update_interval_seconds)

    try:
        await asyncio.gather(receiver(), sender())
    except WebSocketDisconnect:
        # Client disconnected; just exit cleanly
        logging.info("[WebSocket] Client disconnected from /ws/aircraft")
