import os
import requests
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

OPENSKY_URL = "https://opensky-network.org/api/states/all"

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

def fetch_states(lamin: float, lamax: float, lomin: float, lomax: float):
    username = os.getenv("OPENSKY_USERNAME")
    password = os.getenv("OPENSKY_PASSWORD")
    auth = (username, password) if username and password else None

    resp = requests.get(
        OPENSKY_URL,
        params={"lamin": lamin, "lamax": lamax, "lomin": lomin, "lomax": lomax},
        auth=auth,
        timeout=10,
    )
    resp.raise_for_status()
    return resp.json()

@app.get("/api/aircraft")
def api_aircraft(
    lamin: float = 41.0,
    lamax: float = 43.0,
    lomin: float = -88.5,
    lomax: float = -86.5,
):
    raw = fetch_states(lamin, lamax, lomin, lomax)

    aircraft = []
    for s in (raw.get("states") or []):
        icao24 = s[0]
        callsign = (s[1] or "").strip() or None
        lon = s[5]
        lat = s[6]
        alt_m = s[7]
        vel_mps = s[9]
        heading = s[10]
        vert_mps = s[11]

        if lat is None or lon is None:
            continue

        aircraft.append({
            "icao24": icao24,
            "callsign": callsign,
            "lat": float(lat),
            "lon": float(lon),
            "altitude_m": float(alt_m) if alt_m is not None else None,
            "speed_mps": float(vel_mps) if vel_mps is not None else None,
            "heading_deg": float(heading) if heading is not None else None,
            "vertical_rate_mps": float(vert_mps) if vert_mps is not None else None,
        })

    return {"time": raw.get("time"), "aircraft": aircraft}

@app.get("/")
async def root():
    return {"message": "ads-b tracking and collision warning backend"}