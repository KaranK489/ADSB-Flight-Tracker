import { Aircraft } from '../types/aircraft';
import { classifyAircraftType } from './aircraftUtils';

// Backend API response types
interface BackendAircraft {
  icao24: string;
  callsign: string | null;
  lat: number;
  lon: number;
  altitude_m: number | null;
  speed_mps: number | null;
  heading_deg: number | null;
  vertical_rate_mps: number | null;
}

interface BackendResponse {
  time: number | null;
  aircraft: BackendAircraft[];
}

// Infer aircraft category from speed and altitude
function inferAircraftCategory(speedMps: number | null, altitudeM: number | null): number {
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
export function transformBackendAircraft(backendAc: BackendAircraft): Aircraft | null {
  // Skip aircraft with missing essential data (lat/lon are required)
  if (backendAc.lat === null || backendAc.lon === null || 
      isNaN(backendAc.lat) || isNaN(backendAc.lon)) {
    return null;
  }

  const altitude = backendAc.altitude_m ?? 0;
  const velocity = backendAc.speed_mps ?? 0;
  const heading = backendAc.heading_deg ?? 0;
  const verticalRate = backendAc.vertical_rate_mps ?? 0;
  
  // Infer if aircraft is on ground (altitude < 100m or very low speed)
  // But don't filter out - just mark it
  const onGround = altitude < 100 || (altitude < 500 && velocity < 10);
  
  // Infer category from speed and altitude
  const category = inferAircraftCategory(velocity, altitude);
  const type = classifyAircraftType(category);

  return {
    icao24: backendAc.icao24,
    callsign: backendAc.callsign?.trim() || '',
    position: {
      latitude: backendAc.lat,
      longitude: backendAc.lon,
      altitude: Math.max(0, altitude)
    },
    velocity: velocity,
    heading: ((heading % 360) + 360) % 360, // Normalize to 0-360
    verticalRate: verticalRate,
    onGround: onGround,
    lastContact: Date.now() / 1000, // Current timestamp
    type: type,
    category: category
  };
}

/**
 * Fetch aircraft data from backend API
 */
export async function fetchAircraftFromBackend(
  backendUrl: string = 'http://localhost:8000',
  bounds?: { minLat: number; maxLat: number; minLon: number; maxLon: number }
): Promise<Aircraft[]> {
  try {
    // Default bounds (Chicago area - matches backend defaults)
    const params = new URLSearchParams({
      lamin: (bounds?.minLat ?? 41.0).toString(),
      lamax: (bounds?.maxLat ?? 43.0).toString(),
      lomin: (bounds?.minLon ?? -88.5).toString(),
      lomax: (bounds?.maxLon ?? -86.5).toString(),
    });

    const response = await fetch(`${backendUrl}/api/aircraft?${params}`);
    
    if (!response.ok) {
      throw new Error(`Backend API error: ${response.status} ${response.statusText}`);
    }

    const data: BackendResponse = await response.json();
    
    console.log(`[API] Received ${data.aircraft?.length || 0} aircraft from backend`);
    
    // Transform backend aircraft to frontend format
    const aircraft: Aircraft[] = [];
    let skippedCount = 0;
    
    for (const backendAc of data.aircraft) {
      const transformed = transformBackendAircraft(backendAc);
      if (transformed) {
        aircraft.push(transformed);
      } else {
        skippedCount++;
      }
    }

    console.log(`[API] Transformed ${aircraft.length} aircraft, skipped ${skippedCount}`);
    return aircraft;
  } catch (error) {
    console.error('Error fetching aircraft from backend:', error);
    throw error;
  }
}

