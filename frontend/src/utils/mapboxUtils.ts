import { MAPBOX_CONFIG } from "../config/constants";

/**
 * Calculates the approximate radius (in km) of the visible map area from zoom level
 * @param zoom The zoom level (typically 0-20)
 * @param latitude The latitude at the center (affects radius calculation)
 * @returns The approximate radius in kilometers
 */
export function calculateRadiusFromZoom(
  zoom: number,
  latitude: number
): number {
  // At the equator, one degree of longitude is approximately 111 km
  // The visible longitude range at a given zoom level
  const lonRange = 360 / Math.pow(2, zoom);

  // Convert longitude range to kilometers at the given latitude
  // Longitude degrees get smaller as you move away from the equator
  const lonRangeKm = lonRange * 111 * Math.cos((latitude * Math.PI) / 180);

  // The radius is approximately half of the longitude range
  // (assuming roughly square viewport)
  return Math.abs(lonRangeKm / 2);
}

/**
 * Calculates approximate geographic bounds (min/max lat/lon) from a center point and radius.
 *
 * The radius is expected in kilometers and the bounds are computed using simple
 * spherical approximations that are sufficient for map viewport sizing.
 */
export function calculateBoundsFromCenterAndRadius(
  center: { latitude: number; longitude: number },
  radiusKm: number
): { minLat: number; maxLat: number; minLon: number; maxLon: number } {
  const { latitude, longitude } = center;

  // Approximate conversion: ~111 km per degree of latitude
  const kmPerDegLat = 111;
  const latDelta = radiusKm / kmPerDegLat;

  // Longitude degrees shrink with latitude: cos(latitude) factor
  // Guard against cos(±90°) -> 0 to avoid division by zero.
  const latRad = (latitude * Math.PI) / 180;
  const cosLat = Math.cos(latRad) || 1e-6;
  const kmPerDegLon = 111 * cosLat;
  const lonDelta = radiusKm / kmPerDegLon;

  let minLat = latitude - latDelta;
  let maxLat = latitude + latDelta;
  let minLon = longitude - lonDelta;
  let maxLon = longitude + lonDelta;

  // Clamp to valid ranges
  minLat = Math.max(-90, minLat);
  maxLat = Math.min(90, maxLat);
  minLon = Math.max(-180, minLon);
  maxLon = Math.min(180, maxLon);

  return { minLat, maxLat, minLon, maxLon };
}

/**
 * Calculates the midpoint between two geographic positions
 * @param pos1 First position
 * @param pos2 Second position
 * @returns Midpoint position
 */
export function calculateMidpoint(
  pos1: { latitude: number; longitude: number },
  pos2: { latitude: number; longitude: number }
): { latitude: number; longitude: number } {
  // For small distances, simple average works well
  // For larger distances, we'd need spherical interpolation, but for aircraft collisions
  // the distances are typically small enough that simple average is sufficient
  return {
    latitude: (pos1.latitude + pos2.latitude) / 2,
    longitude: (pos1.longitude + pos2.longitude) / 2,
  };
}

/**
 * Calculates the haversine distance between two geographic positions
 * @param pos1 First position
 * @param pos2 Second position
 * @returns Distance in meters
 */
export function haversineDistance(
  pos1: { latitude: number; longitude: number },
  pos2: { latitude: number; longitude: number }
): number {
  const EARTH_RADIUS = 6371000; // meters
  const lat1 = (pos1.latitude * Math.PI) / 180;
  const lat2 = (pos2.latitude * Math.PI) / 180;
  const dLat = ((pos2.latitude - pos1.latitude) * Math.PI) / 180;
  const dLon = ((pos2.longitude - pos1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS * c;
}

/**
 * Calculates the zoom level needed to show a given radius at a specific latitude
 * This is the inverse of calculateRadiusFromZoom
 * @param radiusKm Desired radius in kilometers
 * @param latitude Latitude at the center (affects calculation)
 * @returns Zoom level (typically 0-20)
 */
export function calculateZoomFromRadius(
  radiusKm: number,
  latitude: number
): number {
  // Inverse of calculateRadiusFromZoom
  // radiusKm = lonRangeKm / 2
  // lonRangeKm = lonRange * 111 * cos(latitude)
  // lonRange = 360 / 2^zoom
  // So: radiusKm = (360 / 2^zoom) * 111 * cos(latitude) / 2
  // Solving for zoom:
  // 2^zoom = (360 * 111 * cos(latitude)) / (2 * radiusKm)
  // zoom = log2((360 * 111 * cos(latitude)) / (2 * radiusKm))

  const lonRangeKm = radiusKm * 2;
  const lonRangeDegrees =
    lonRangeKm / (111 * Math.cos((latitude * Math.PI) / 180));
  const zoom = Math.log2(360 / lonRangeDegrees);

  return Math.max(0, Math.min(20, zoom));
}

/**
 * Validates a Mapbox access token
 * @param token The Mapbox access token to validate
 * @returns Object with isValid boolean and error message if invalid
 */
export async function validateMapboxToken(
  token: string
): Promise<{ isValid: boolean; error?: string }> {
  // Check if token is empty or the default placeholder
  if (!token || token.trim() === "") {
    return {
      isValid: false,
      error: "Mapbox access token is not provided",
    };
  }

  // Check if it's the default example token
  if (token === MAPBOX_CONFIG.DEFAULT_TOKEN || token.includes("example")) {
    return {
      isValid: false,
      error:
        "Invalid Mapbox access token - please provide a valid token in VITE_MAPBOX_TOKEN environment variable",
    };
  }

  // Check token format (Mapbox tokens start with 'pk.')
  if (!token.startsWith("pk.")) {
    return {
      isValid: false,
      error: 'Invalid Mapbox token format - tokens should start with "pk."',
    };
  }

  // Optionally validate token by making a request to Mapbox API
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    // Try to fetch a simple tile to validate the token
    const response = await fetch(
      `https://api.mapbox.com/tokens/v2?access_token=${token}`,
      {
        signal: controller.signal,
        method: "GET",
      }
    );

    clearTimeout(timeoutId);

    if (!response.ok) {
      if (response.status === 401) {
        return {
          isValid: false,
          error: "Invalid Mapbox access token - authentication failed",
        };
      }
      return {
        isValid: false,
        error: `Mapbox API error: ${response.status} ${response.statusText}`,
      };
    }

    return { isValid: true };
  } catch (error: any) {
    // If it's a network error or timeout, we'll be lenient and allow the token
    // since the format check passed - the actual map will fail if invalid
    // This handles cases where the user might be offline or Mapbox API is temporarily unavailable
    if (error.name === "AbortError") {
      // Timeout - format check passed, so allow it but log a warning
      console.warn(
        "Mapbox token validation timed out, but format check passed. Proceeding..."
      );
      return { isValid: true };
    }

    // For other network errors, we'll be lenient and allow it (format check passed)
    // The map component will show errors if the token is truly invalid
    console.warn(
      "Mapbox token validation failed due to network error, but format check passed. Proceeding...",
      error
    );
    return { isValid: true };
  }
}
