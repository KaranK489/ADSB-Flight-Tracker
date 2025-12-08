import { Aircraft, Position, PredictedTrajectory } from '../types/aircraft';

const EARTH_RADIUS = 6371000; 


function toRadians(degrees: number): number {
  return degrees * Math.PI / 180;
}


function toDegrees(radians: number): number {
  return radians * 180 / Math.PI;
}


export function predictPosition(
  currentPos: Position,
  velocity: number,//m/s
  heading: number,//degrees
  verticalRate: number, 
  timeSeconds: number
): Position {
  const distance = velocity * timeSeconds;
  
  const lat1 = toRadians(currentPos.latitude);
  const lon1 = toRadians(currentPos.longitude);
  const bearing = toRadians(heading);
  
  const angularDistance = distance / EARTH_RADIUS;
  
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing)
  );
  
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
  );
  
  const newAltitude = currentPos.altitude + (verticalRate * timeSeconds);
  
  return {
    latitude: toDegrees(lat2),
    longitude: toDegrees(lon2),
    altitude: Math.max(0, newAltitude)
  };
}


export function generateTrajectory(
  aircraft: Aircraft,
  predictionTimeSeconds: number = 300, 
  intervalSeconds: number = 30
): PredictedTrajectory {
  const positions: Position[] = [aircraft.position];
  const steps = Math.floor(predictionTimeSeconds / intervalSeconds);
  
  let currentPos = aircraft.position;
  
  for (let i = 1; i <= steps; i++) {
    currentPos = predictPosition(
      currentPos,
      aircraft.velocity,
      aircraft.heading,
      aircraft.verticalRate,
      intervalSeconds
    );
    positions.push(currentPos);
  }
  
  const confidence = Math.max(0, 1 - (predictionTimeSeconds / 600));
  
  return {
    icao24: aircraft.icao24,
    positions,
    confidence
  };
}


export function generateTrajectoryCone(
  aircraft: Aircraft,
  predictionTimeSeconds: number = 300,
  coneAngleDegrees: number = 30
): PredictedTrajectory[] {
  const trajectories: PredictedTrajectory[] = [];
  const angleStep = coneAngleDegrees / 4;
  
  for (let i = -2; i <= 2; i++) {
    const headingVariation = i * angleStep;
    const modifiedAircraft = {
      ...aircraft,
      heading: (aircraft.heading + headingVariation + 360) % 360
    };
    
    const trajectory = generateTrajectory(modifiedAircraft, predictionTimeSeconds, 30);
    trajectory.confidence = trajectory.confidence * (1 - Math.abs(i) * 0.15);
    trajectories.push(trajectory);
  }
  
  return trajectories;
}

export function trajectoryToPath(trajectory: PredictedTrajectory): number[][] {
  return trajectory.positions.map(pos => [
    pos.longitude,
    pos.latitude,
    pos.altitude
  ]);
}


export function generateFlightPath(
  positions: Position[],
  maxPoints: number = 50
): number[][] {
  const step = Math.max(1, Math.floor(positions.length / maxPoints));
  const sampledPositions = positions.filter((_, i) => i % step === 0);
  
  return sampledPositions.map(pos => [
    pos.longitude,
    pos.latitude,
    pos.altitude
  ]);
}
