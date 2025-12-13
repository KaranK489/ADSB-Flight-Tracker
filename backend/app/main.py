"""
FastAPI backend for ADS-B tracking and collision warning system.

This module provides REST API endpoints for fetching and serving aircraft data
from the OpenSky Network API.
"""
from pathlib import Path

# Load environment variables from .env file before importing other modules
# This ensures environment variables are available when modules are imported
from dotenv import load_dotenv

# Look for .env file in the backend directory
env_path = Path(__file__).parent.parent / ".env"
load_dotenv(dotenv_path=env_path)

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

from app.opensky_client import OpenSkyClient  # noqa: E402
from app.aircraft_parser import parse_opensky_response  # noqa: E402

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

# Initialize OpenSky API client
# Rate limits can be adjusted based on your account tier
opensky_client = OpenSkyClient(
    max_requests_per_second=8,   # Adjust based on your OpenSky account limits
    max_requests_per_minute=50,   # Adjust based on your OpenSky account limits
)


@app.get("/api/aircraft")
def api_aircraft(
    lamin: float = 41.0,
    lamax: float = 43.0,
    lomin: float = -88.5,
    lomax: float = -86.5,
):
    """
    Fetch aircraft data from OpenSky Network API for the specified geographic bounds.
    
    Args:
        lamin: Minimum latitude (southern bound)
        lamax: Maximum latitude (northern bound)
        lomin: Minimum longitude (western bound)
        lomax: Maximum longitude (eastern bound)
        
    Returns:
        Dict with 'time' (timestamp) and 'aircraft' (list of aircraft data)
    """
    # Fetch raw data from OpenSky API
    raw_response = opensky_client.fetch_states(lamin, lamax, lomin, lomax)
    
    # Parse and transform the response
    return parse_opensky_response(raw_response)


@app.get("/")
async def root():
    return {"message": "ads-b tracking and collision warning backend"}