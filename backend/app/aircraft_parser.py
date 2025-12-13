"""
Parser for transforming OpenSky Network API responses into structured aircraft data.

The OpenSky API returns aircraft states as arrays. This module provides functions
to parse and transform this data into a more usable format.
"""

from typing import List, Dict, Any, Optional


def parse_aircraft_state(state_array: List[Any]) -> Optional[Dict[str, Any]]:
    """
    Parse a single aircraft state array from OpenSky API.

    OpenSky API state array format (indices):
    0: icao24 (string)
    1: callsign (string or null)
    2: origin_country (string)
    3: time_position (int or null)
    4: last_contact (int)
    5: longitude (float or null)
    6: latitude (float or null)
    7: baro_altitude (float or null)
    8: on_ground (bool)
    9: velocity (float or null)
    10: true_track (float or null)
    11: vertical_rate (float or null)
    12: sensors (array of ints or null)
    13: geo_altitude (float or null)
    14: squawk (string or null)
    15: spi (bool)
    16: position_source (int)

    Args:
        state_array: Array of aircraft state data from OpenSky API

    Returns:
        Dict with parsed aircraft data, or None if invalid (missing lat/lon)
    """
    if len(state_array) < 17:
        return None

    icao24 = state_array[0]
    callsign = (state_array[1] or "").strip() or None
    lon = state_array[5]
    lat = state_array[6]
    alt_m = state_array[7]
    vel_mps = state_array[9]
    heading = state_array[10]
    vert_mps = state_array[11]

    # Skip aircraft without valid position data
    if lat is None or lon is None:
        return None

    return {
        "icao24": icao24,
        "callsign": callsign,
        "lat": float(lat),
        "lon": float(lon),
        "altitude_m": float(alt_m) if alt_m is not None else None,
        "speed_mps": float(vel_mps) if vel_mps is not None else None,
        "heading_deg": float(heading) if heading is not None else None,
        "vertical_rate_mps": float(vert_mps) if vert_mps is not None else None,
    }


def parse_opensky_response(api_response: Dict[str, Any]) -> Dict[str, Any]:
    """
    Parse OpenSky API response and transform into structured format.

    Args:
        api_response: Raw response from OpenSky API (has 'time' and 'states' keys)

    Returns:
        Dict with 'time' and 'aircraft' (list of parsed aircraft)
    """
    states = api_response.get("states") or []
    aircraft = []

    for state_array in states:
        parsed = parse_aircraft_state(state_array)
        if parsed:
            aircraft.append(parsed)

    return {
        "time": api_response.get("time"),
        "aircraft": aircraft,
    }
