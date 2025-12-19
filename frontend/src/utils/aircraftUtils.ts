import { Aircraft, AircraftType, VerticalTrend } from "../types/aircraft";
import { defaultTheme } from "../config/markerTheme";

const VERTICAL_RATE_THRESHOLD_MPS = (300 * 0.3048) / 60;
const VERTICAL_TREND_TINT_STRENGTH = 0.35;

export function classifyAircraftType(category: number): AircraftType {
  // Category codes:
  // A0=No info
  // A1=Light (< 15,500 lbs)
  //A2=Small (15,500 to 75,000 lbs)
  // A3=Large (75,000 to 300,000 lbs)
  //A4=High Vortex Large (B757)
  //A5=Heavy (> 300,000 lbs)
  //A6=High Performance (> 5g acceleration and > 400 kts)
  //A7=Rotorcraft
  //B1-B7=Various specific types
  //C1-C4=Gliders, balloons, parachutists, ultralights

  if (category === 7 || category === 17) {
    return AircraftType.ROTARY_WING;
  }

  if (category === 6 || category === 16) {
    return AircraftType.MILITARY; //High performance
  }

  if (category >= 3 && category <= 5) {
    return AircraftType.LARGE_JET;
  }

  if (category === 2) {
    return AircraftType.SMALL_JET;
  }

  if (category === 1) {
    return AircraftType.LIGHT_AIRCRAFT;
  }

  return AircraftType.UNKNOWN;
}

/**
 * Returns color for aircraft type (uses theme)
 */
export function getAircraftColor(type: AircraftType): [number, number, number] {
  return defaultTheme.aircraft.fill[type];
}

export function getVerticalTrend(aircraft: Aircraft): VerticalTrend {
  return getVerticalTrendFromVerticalRate(aircraft.verticalRate);
}

export function getVerticalTrendFromVerticalRate(
  verticalRate: number
): VerticalTrend {
  if (verticalRate > VERTICAL_RATE_THRESHOLD_MPS) {
    return "CLIMBING";
  }
  if (verticalRate < -VERTICAL_RATE_THRESHOLD_MPS) {
    return "DESCENDING";
  }
  return "LEVEL";
}

export function getVerticalTrendArrow(trend: VerticalTrend): string {
  switch (trend) {
    case "CLIMBING":
      return "^";
    case "DESCENDING":
      return "v";
    default:
      return ">";
  }
}

export function getVerticalTrendColor(
  trend: VerticalTrend
): [number, number, number] {
  switch (trend) {
    case "CLIMBING":
      return defaultTheme.verticalTrend.climbing;
    case "DESCENDING":
      return defaultTheme.verticalTrend.descending;
    default:
      return defaultTheme.verticalTrend.level;
  }
}

export function applyVerticalTrendTint(
  baseColor: [number, number, number],
  trend: VerticalTrend
): [number, number, number] {
  const tint = getVerticalTrendColor(trend);
  return [
    Math.round(
      baseColor[0] * (1 - VERTICAL_TREND_TINT_STRENGTH) +
        tint[0] * VERTICAL_TREND_TINT_STRENGTH
    ),
    Math.round(
      baseColor[1] * (1 - VERTICAL_TREND_TINT_STRENGTH) +
        tint[1] * VERTICAL_TREND_TINT_STRENGTH
    ),
    Math.round(
      baseColor[2] * (1 - VERTICAL_TREND_TINT_STRENGTH) +
        tint[2] * VERTICAL_TREND_TINT_STRENGTH
    ),
  ];
}

export function getAircraftSize(type: AircraftType): number {
  switch (type) {
    case AircraftType.LARGE_JET:
      return 8;
    case AircraftType.SMALL_JET:
      return 6;
    case AircraftType.LIGHT_AIRCRAFT:
      return 4;
    case AircraftType.ROTARY_WING:
      return 5;
    case AircraftType.MILITARY:
      return 7;
    default:
      return 4;
  }
}

// Note: This function is not currently used in the codebase.
// If needed in the future, consider returning icon component names or using a different approach.
export function getAircraftIcon(_type: AircraftType): string {
  // Return empty string since we're using Lucide icons in components instead
  return "";
}

export function isInBounds(
  aircraft: Aircraft,
  bounds: { north: number; south: number; east: number; west: number }
): boolean {
  const { latitude, longitude } = aircraft.position;

  return (
    latitude <= bounds.north &&
    latitude >= bounds.south &&
    longitude <= bounds.east &&
    longitude >= bounds.west
  );
}

export function filterAircraft(
  aircraft: Aircraft[],
  filter: {
    types?: Set<AircraftType>;
    minAltitude?: number;
    maxAltitude?: number;
    onlyAirborne?: boolean;
  }
): Aircraft[] {
  return aircraft.filter((a) => {
    if (filter.types && filter.types.size > 0 && !filter.types.has(a.type)) {
      return false;
    }

    if (
      filter.minAltitude !== undefined &&
      a.position.altitude < filter.minAltitude
    ) {
      return false;
    }

    if (
      filter.maxAltitude !== undefined &&
      a.position.altitude > filter.maxAltitude
    ) {
      return false;
    }

    if (filter.onlyAirborne && a.onGround) {
      return false;
    }

    return true;
  });
}
