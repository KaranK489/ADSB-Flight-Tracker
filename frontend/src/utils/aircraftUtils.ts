import { Aircraft, AircraftType } from '../types/aircraft';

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
    return AircraftType.MILITARY;//High performance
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
 * Returns color for aircraft type
 */
export function getAircraftColor(type: AircraftType): [number, number, number] {
  switch (type) {
    case AircraftType.LARGE_JET:
      return [0, 120, 255]; // Blue
    case AircraftType.SMALL_JET:
      return [0, 200, 150]; // Teal
    case AircraftType.LIGHT_AIRCRAFT:
      return [100, 200, 100]; // Green
    case AircraftType.ROTARY_WING:
      return [255, 150, 0]; // Orange
    case AircraftType.MILITARY:
      return [255, 50, 50]; // Red
    default:
      return [150, 150, 150]; // Gray
  }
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


export function getAircraftIcon(type: AircraftType): string {
  switch (type) {
    case AircraftType.LARGE_JET:
      return '✈️';
    case AircraftType.SMALL_JET:
      return '🛩️';
    case AircraftType.LIGHT_AIRCRAFT:
      return '🛩';
    case AircraftType.ROTARY_WING:
      return '🚁';
    case AircraftType.MILITARY:
      return '✈';
    default:
      return '▲';
  }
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
  return aircraft.filter(a => {
    if (filter.types && filter.types.size > 0 && !filter.types.has(a.type)) {
      return false;
    }
    
    if (filter.minAltitude !== undefined && a.position.altitude < filter.minAltitude) {
      return false;
    }
    
    if (filter.maxAltitude !== undefined && a.position.altitude > filter.maxAltitude) {
      return false;
    }
    
    if (filter.onlyAirborne && a.onGround) {
      return false;
    }
    
    return true;
  });
}
