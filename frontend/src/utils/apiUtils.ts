import { Aircraft } from "../types/aircraft";
import { classifyAircraftType } from "./aircraftUtils";
import { CollisionWarning, CollisionSettings } from "./collisionDetection";
import { BACKEND_CONFIG } from "../config/constants";

// Backend aircraft record type (from backend REST/WebSocket payloads)
interface BackendAircraft {
  icao24: string;
  callsign: string | null;
  lat: number | null;
  lon: number | null;
  last_seen?: string | null;
  alt_m?: number | null;
  ground_speed_mps?: number | null;
  track_deg?: number | null;
  vertical_rate_mps?: number | null;
  altitude_m?: number | null;
  speed_mps?: number | null;
  heading_deg?: number | null;
}

// Infer aircraft category from speed and altitude
function inferAircraftCategory(
  speedMps: number | null,
  altitudeM: number | null
): number {
  if (!speedMps || !altitudeM) return 0; // Unknown

  const speedKnots = speedMps * 1.94384;

  // High performance (military) - very fast
  if (speedKnots > 400) return 6;

  // Heavy/Large jets - fast and high altitude
  if (speedKnots > 250 && altitudeM > 8000) return 5;

  // Large jets - medium-fast, high altitude
  if (speedKnots > 200 && altitudeM > 5000) return 3;

  // Small jets - medium speed
  if (speedKnots > 150 && altitudeM > 3000) return 2;

  // Light aircraft - slower
  if (speedKnots > 80) return 1;

  // Rotary wing - slow, low altitude
  if (speedKnots < 150 && altitudeM < 5000) return 7;

  return 0; // Unknown
}

/**
 * Transform backend API response to frontend Aircraft format
 */
export function transformBackendAircraft(
  backendAc: BackendAircraft
): Aircraft | null {
  // Skip aircraft with missing essential data (lat/lon are required)
  if (
    backendAc.lat === null ||
    backendAc.lon === null ||
    isNaN(backendAc.lat) ||
    isNaN(backendAc.lon)
  ) {
    return null;
  }

  const altitude = backendAc.alt_m ?? backendAc.altitude_m ?? 0;
  const velocity = backendAc.ground_speed_mps ?? backendAc.speed_mps ?? 0;
  const heading = backendAc.track_deg ?? backendAc.heading_deg ?? 0;
  const verticalRate = backendAc.vertical_rate_mps ?? 0;

  const lastSeenMs = backendAc.last_seen
    ? Date.parse(backendAc.last_seen)
    : Number.NaN;
  const lastContact = Number.isFinite(lastSeenMs)
    ? lastSeenMs / 1000
    : Date.now() / 1000;

  // Infer if aircraft is on ground (altitude < 100m or very low speed)
  // But don't filter out - just mark it
  const onGround = altitude < 100 || (altitude < 500 && velocity < 10);

  // Infer category from speed and altitude
  const category = inferAircraftCategory(velocity, altitude);
  const type = classifyAircraftType(category);

  return {
    icao24: backendAc.icao24,
    callsign: backendAc.callsign?.trim() || "",
    position: {
      latitude: backendAc.lat,
      longitude: backendAc.lon,
      altitude: Math.max(0, altitude),
    },
    velocity: velocity,
    heading: ((heading % 360) + 360) % 360, // Normalize to 0-360
    verticalRate: verticalRate,
    onGround: onGround,
    lastContact: lastContact,
    type: type,
    category: category,
  };
}

/**
 * Call backend API to detect collisions
 */
export async function detectCollisionsBackend(
  aircraft: Aircraft[],
  settings: CollisionSettings
): Promise<CollisionWarning[]> {
  const backendUrl = import.meta.env.VITE_BACKEND_URL || BACKEND_CONFIG.DEFAULT_URL;
  
  try {
    const response = await fetch(`${backendUrl}/api/detect-collisions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        aircraft: aircraft,
        settings: settings,
      }),
    });

    if (!response.ok) {
      throw new Error(`Backend collision detection failed: ${response.statusText}`);
    }

    const data = await response.json();
    return data.warnings || [];
  } catch (error) {
    console.error("Error calling backend collision detection:", error);
    // Fallback to empty array on error
    return [];
  }
}
