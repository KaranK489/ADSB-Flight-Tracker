"""
Collision detection algorithm for aircraft tracking.

This module provides functions to detect potential collisions between aircraft
using CPA (Closest Point of Approach) calculations and risk assessment.
"""

import math
from typing import Dict, List, Any, Optional, Tuple

EARTH_RADIUS = 6371000  # meters
NM_TO_METERS = 1852
FT_TO_METERS = 0.3048
COARSE_CPA_STEP_SECONDS = 10
FINE_CPA_STEP_SECONDS = 1
CPA_REFINE_WINDOW_SECONDS = 10
VERTICAL_RATE_TREND_MPS = (300 * FT_TO_METERS) / 60


def get_vertical_trend_from_vertical_rate(vertical_rate: float) -> str:
    if vertical_rate > VERTICAL_RATE_TREND_MPS:
        return "CLIMBING"
    if vertical_rate < -VERTICAL_RATE_TREND_MPS:
        return "DESCENDING"
    return "LEVEL"


def get_vertical_trend(aircraft: Dict[str, Any]) -> str:
    return get_vertical_trend_from_vertical_rate(aircraft["verticalRate"])


def haversine_distance(pos1: Dict[str, float], pos2: Dict[str, float]) -> float:
    """Calculate haversine distance between two positions."""
    lat1 = math.radians(pos1["latitude"])
    lat2 = math.radians(pos2["latitude"])
    d_lat = math.radians(pos2["latitude"] - pos1["latitude"])
    d_lon = math.radians(pos2["longitude"] - pos1["longitude"])

    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(d_lon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return EARTH_RADIUS * c


def predict_position(
    aircraft: Dict[str, Any], time_seconds: float
) -> Dict[str, float]:
    """Predict aircraft position after time_seconds."""
    distance = aircraft["velocity"] * time_seconds
    bearing = math.radians(aircraft["heading"])

    lat1 = math.radians(aircraft["position"]["latitude"])
    lon1 = math.radians(aircraft["position"]["longitude"])

    angular_distance = distance / EARTH_RADIUS

    lat2 = math.asin(
        math.sin(lat1) * math.cos(angular_distance)
        + math.cos(lat1) * math.sin(angular_distance) * math.cos(bearing)
    )

    lon2 = lon1 + math.atan2(
        math.sin(bearing) * math.sin(angular_distance) * math.cos(lat1),
        math.cos(angular_distance) - math.sin(lat1) * math.sin(lat2),
    )

    return {
        "latitude": math.degrees(lat2),
        "longitude": math.degrees(lon2),
        "altitude": aircraft["position"]["altitude"]
        + aircraft["verticalRate"] * time_seconds,
    }


def are_on_parallel_paths(
    aircraft1: Dict[str, Any],
    aircraft2: Dict[str, Any],
    current_dist: float,
    cpa_dist: float,
) -> bool:
    """Check if two aircraft are on parallel paths (like parallel runways)."""
    heading_diff = abs(aircraft1["heading"] - aircraft2["heading"])
    normalized_heading_diff = min(heading_diff, 360 - heading_diff)

    if normalized_heading_diff < 15:
        separation_change = cpa_dist - current_dist
        if separation_change >= -500:  # Separation is maintained or increasing
            return True

    return False


def are_diverging(
    aircraft1: Dict[str, Any],
    aircraft2: Dict[str, Any],
    current_dist: float,
    cpa_dist: float,
) -> bool:
    """Check if aircraft are diverging (moving away from each other)."""
    if cpa_dist > current_dist + 1000:
        return True

    heading1_rad = math.radians(aircraft1["heading"])
    heading2_rad = math.radians(aircraft2["heading"])

    v1x = aircraft1["velocity"] * math.sin(heading1_rad)
    v1y = aircraft1["velocity"] * math.cos(heading1_rad)
    v2x = aircraft2["velocity"] * math.sin(heading2_rad)
    v2y = aircraft2["velocity"] * math.cos(heading2_rad)

    rvx = v2x - v1x
    rvy = v2y - v1y

    lat1 = math.radians(aircraft1["position"]["latitude"])
    lon1 = math.radians(aircraft1["position"]["longitude"])
    lat2 = math.radians(aircraft2["position"]["latitude"])
    lon2 = math.radians(aircraft2["position"]["longitude"])

    dx = (lon2 - lon1) * math.cos((lat1 + lat2) / 2) * EARTH_RADIUS
    dy = (lat2 - lat1) * EARTH_RADIUS

    dot_product = dx * rvx + dy * rvy

    if dot_product > 0:
        return True

    return False


def calculate_cpa(
    aircraft1: Dict[str, Any],
    aircraft2: Dict[str, Any],
    time_horizon: float = 300,
    cone_half_angle: float = 15,
) -> Dict[str, float]:
    """Calculate Closest Point of Approach between two aircraft."""
    min_distance = float("inf")
    min_time = 0
    min_horizontal = 0
    min_vertical = 0

    heading_combinations = (
        [
            [-cone_half_angle, -cone_half_angle],
            [cone_half_angle, cone_half_angle],
            [-cone_half_angle, cone_half_angle],
            [cone_half_angle, -cone_half_angle],
        ]
        if cone_half_angle > 0
        else [[0, 0]]
    )

    for heading_var1, heading_var2 in heading_combinations:
        mod_aircraft1 = {
            **aircraft1,
            "heading": ((aircraft1["heading"] + heading_var1) % 360 + 360) % 360,
        }
        mod_aircraft2 = {
            **aircraft2,
            "heading": ((aircraft2["heading"] + heading_var2) % 360 + 360) % 360,
        }

        local_min_distance = float("inf")
        local_min_time = 0.0
        local_min_horizontal = 0.0
        local_min_vertical = 0.0

        t = 0.0
        while t <= time_horizon:
            pos1 = predict_position(mod_aircraft1, t)
            pos2 = predict_position(mod_aircraft2, t)

            horizontal_dist = haversine_distance(pos1, pos2)
            vertical_dist = abs(pos1["altitude"] - pos2["altitude"])
            total_dist = math.sqrt(horizontal_dist**2 + vertical_dist**2)

            if total_dist < local_min_distance:
                local_min_distance = total_dist
                local_min_time = t
                local_min_horizontal = horizontal_dist
                local_min_vertical = vertical_dist

            t += COARSE_CPA_STEP_SECONDS

        refine_start = max(0.0, local_min_time - CPA_REFINE_WINDOW_SECONDS)
        refine_end = min(time_horizon, local_min_time + CPA_REFINE_WINDOW_SECONDS)

        t = refine_start
        while t <= refine_end:
            pos1 = predict_position(mod_aircraft1, t)
            pos2 = predict_position(mod_aircraft2, t)

            horizontal_dist = haversine_distance(pos1, pos2)
            vertical_dist = abs(pos1["altitude"] - pos2["altitude"])
            total_dist = math.sqrt(horizontal_dist**2 + vertical_dist**2)

            if total_dist < local_min_distance:
                local_min_distance = total_dist
                local_min_time = t
                local_min_horizontal = horizontal_dist
                local_min_vertical = vertical_dist

            t += FINE_CPA_STEP_SECONDS

        if local_min_distance < min_distance:
            min_distance = local_min_distance
            min_time = local_min_time
            min_horizontal = local_min_horizontal
            min_vertical = local_min_vertical

    return {
        "time": min_time,
        "distance": min_distance,
        "horizontalDistance": min_horizontal,
        "verticalDistance": min_vertical,
    }


def calculate_ml_risk_adjustment(
    aircraft1: Dict[str, Any],
    aircraft2: Dict[str, Any],
    horizontal_sep: float,
    vertical_sep: float,
    time_to_cpa: float,
) -> float:
    """Calculate ML-based risk adjustment."""
    adjustment = 0.0
    vertical_sep_threshold = 1000 * FT_TO_METERS

    speed_diff = abs(aircraft1["velocity"] - aircraft2["velocity"])
    avg_speed = (aircraft1["velocity"] + aircraft2["velocity"]) / 2
    if avg_speed > 200 and speed_diff > 100:
        adjustment += 3

    is_large_jet1 = aircraft1["type"] in ["LARGE_JET", "SMALL_JET"]
    is_large_jet2 = aircraft2["type"] in ["LARGE_JET", "SMALL_JET"]
    both_high_altitude = (
        aircraft1["position"]["altitude"] > 8000
        and aircraft2["position"]["altitude"] > 8000
    )

    if is_large_jet1 and is_large_jet2 and both_high_altitude:
        adjustment -= 5
    elif (
        aircraft1["type"] == "LIGHT_AIRCRAFT" or aircraft2["type"] == "LIGHT_AIRCRAFT"
    ) and (
        aircraft1["position"]["altitude"] < 3000
        or aircraft2["position"]["altitude"] < 3000
    ):
        adjustment += 3

    trend1 = get_vertical_trend(aircraft1)
    trend2 = get_vertical_trend(aircraft2)
    both_climbing = trend1 == "CLIMBING" and trend2 == "CLIMBING"
    both_descending = trend1 == "DESCENDING" and trend2 == "DESCENDING"
    if (both_climbing or both_descending) and vertical_sep < vertical_sep_threshold:
        adjustment += 4

    altitude_delta = (
        aircraft1["position"]["altitude"] - aircraft2["position"]["altitude"]
    )
    relative_vertical_rate = aircraft1["verticalRate"] - aircraft2["verticalRate"]
    vertical_closure_trend = get_vertical_trend_from_vertical_rate(
        relative_vertical_rate
    )

    if vertical_closure_trend != "LEVEL":
        if (
            altitude_delta * relative_vertical_rate < 0
            and vertical_sep < vertical_sep_threshold * 1.5
        ):
            adjustment += 4
        elif (
            altitude_delta * relative_vertical_rate > 0
            and vertical_sep < vertical_sep_threshold
        ):
            adjustment -= 3

    if time_to_cpa < 30 and horizontal_sep < 3000:
        adjustment += 10

    return adjustment


def calculate_risk(
    horizontal_sep: float,
    vertical_sep: float,
    time_to_cpa: float,
    settings: Dict[str, float],
    aircraft1: Optional[Dict[str, Any]] = None,
    aircraft2: Optional[Dict[str, Any]] = None,
) -> float:
    """Calculate collision risk percentage."""
    max_horizontal_meters = settings["maxHorizontalSeparation"] * NM_TO_METERS
    max_vertical_meters = settings["maxVerticalSeparation"] * FT_TO_METERS

    horizontal_risk = max(0, 1 - horizontal_sep / max_horizontal_meters)
    vertical_risk = max(0, 1 - vertical_sep / max_vertical_meters)

    combined_risk = math.sqrt(horizontal_risk * vertical_risk)

    base_risk = combined_risk * 60

    normalized_time = max(0, min(1, time_to_cpa / settings["predictionHorizon"]))
    time_factor = 1 - normalized_time * 0.5

    distance_factor = math.exp(-horizontal_sep / (max_horizontal_meters * 0.5))

    final_risk = base_risk * time_factor * (1 + distance_factor * 0.3)

    if aircraft1 and aircraft2:
        ml_adjustment = calculate_ml_risk_adjustment(
            aircraft1, aircraft2, horizontal_sep, vertical_sep, time_to_cpa
        )
        final_risk += ml_adjustment * 0.5

    return min(85, max(0, final_risk))


def detect_collisions(
    aircraft: List[Dict[str, Any]], settings: Dict[str, float]
) -> List[Dict[str, Any]]:
    """
    Detect potential collisions between aircraft.

    Args:
        aircraft: List of aircraft dictionaries
        settings: Collision detection settings

    Returns:
        List of collision warnings
    """
    warnings = []

    airborne_aircraft = [
        a for a in aircraft if not a.get("onGround", False) and a.get("velocity", 0) > 50
    ]

    max_horizontal_meters = settings["maxHorizontalSeparation"] * NM_TO_METERS
    max_vertical_meters = settings["maxVerticalSeparation"] * FT_TO_METERS

    for i in range(len(airborne_aircraft)):
        for j in range(i + 1, len(airborne_aircraft)):
            a1 = airborne_aircraft[i]
            a2 = airborne_aircraft[j]

            current_horizontal_dist = haversine_distance(
                a1["position"], a2["position"]
            )
            current_vertical_dist = abs(
                a1["position"]["altitude"] - a2["position"]["altitude"]
            )

            max_travel_distance = (
                max(a1["velocity"], a2["velocity"]) * settings["predictionHorizon"]
            )
            max_vertical_travel = (
                abs(a1["verticalRate"] - a2["verticalRate"])
                * settings["predictionHorizon"]
            )

            if current_horizontal_dist > max_horizontal_meters + max_travel_distance * 2:
                continue

            if current_vertical_dist > max_vertical_meters + max_vertical_travel:
                continue

            cpa = calculate_cpa(
                a1, a2, settings["predictionHorizon"], settings["coneHalfAngle"]
            )

            horizontal_nm = cpa["horizontalDistance"] / NM_TO_METERS
            vertical_ft = cpa["verticalDistance"] / FT_TO_METERS
            current_horizontal_meters = current_horizontal_dist

            if are_on_parallel_paths(
                a1, a2, current_horizontal_meters, cpa["horizontalDistance"]
            ):
                continue

            if are_diverging(a1, a2, current_horizontal_meters, cpa["horizontalDistance"]):
                continue

            a1_landing = a1["position"]["altitude"] < 2000 and a1["verticalRate"] < -1
            a2_landing = a2["position"]["altitude"] < 2000 and a2["verticalRate"] < -1
            altitude_diff = abs(
                a1["position"]["altitude"] - a2["position"]["altitude"]
            )

            if (a1_landing or a2_landing) and altitude_diff > 3000:
                continue

            if (
                horizontal_nm <= settings["maxHorizontalSeparation"]
                and vertical_ft <= settings["maxVerticalSeparation"]
            ):
                risk = calculate_risk(
                    cpa["horizontalDistance"],
                    cpa["verticalDistance"],
                    cpa["time"],
                    settings,
                    a1,
                    a2,
                )

                if risk >= 5:
                    warnings.append(
                        {
                            "aircraft1": a1,
                            "aircraft2": a2,
                            "riskPercentage": risk,
                            "cpaTime": cpa["time"],
                            "cpaDistance": cpa["distance"],
                            "horizontalSeparation": horizontal_nm,
                            "verticalSeparation": vertical_ft,
                            "timeToConflict": cpa["time"],
                        }
                    )

    warnings.sort(key=lambda x: x["riskPercentage"], reverse=True)
    return warnings
