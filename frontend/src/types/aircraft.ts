export enum AircraftType {
  LARGE_JET = 'LARGE_JET',
  SMALL_JET = 'SMALL_JET',
  LIGHT_AIRCRAFT = 'LIGHT_AIRCRAFT',
  ROTARY_WING = 'ROTARY_WING',
  MILITARY = 'MILITARY',
  UNKNOWN = 'UNKNOWN'
}

export type VerticalTrend = 'CLIMBING' | 'DESCENDING' | 'LEVEL';

export interface Position {
  longitude: number;
  latitude: number;
  altitude: number;//in meters
}

export interface Aircraft {
  icao24: string; 
  callsign: string;
  position: Position;
  velocity: number;//m/s
  heading: number;//degrees (0-360)
  verticalRate: number;//m/s
  onGround: boolean;
  lastContact: number;
  type: AircraftType;
  category: number;
}

export interface FlightPath {
  icao24: string;
  positions: Position[];
  timestamps: number[];
}

export interface PredictedTrajectory {
  icao24: string;
  positions: Position[];
  confidence: number;//0-1
}

export interface AircraftFilter {
  types: Set<AircraftType>;
  minAltitude?: number;
  maxAltitude?: number;
  onlyAirborne?: boolean;
}

export interface ViewBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}
