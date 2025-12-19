import { Aircraft, Position, AircraftType } from '../types/aircraft';
import { getVerticalTrend, getVerticalTrendFromVerticalRate } from './aircraftUtils';

export interface CollisionWarning {
  aircraft1: Aircraft;
  aircraft2: Aircraft;
  riskPercentage: number;
  cpaTime: number; 
  cpaDistance: number; 
  horizontalSeparation: number; 
  verticalSeparation: number; 
  timeToConflict: number;
}

export interface CollisionSettings {
  maxHorizontalSeparation: number; 
  maxVerticalSeparation: number;
  predictionHorizon: number; 
  coneHalfAngle: number; 
  distanceSensitivity: number; 
  timeSensitivity: number;
}

const EARTH_RADIUS = 6371000;
const NM_TO_METERS = 1852; 
const FT_TO_METERS = 0.3048;
const COARSE_CPA_STEP_SECONDS = 10;
const FINE_CPA_STEP_SECONDS = 1;
const CPA_REFINE_WINDOW_SECONDS = 10;


function haversineDistance(pos1: Position, pos2: Position): number {
  const lat1 = pos1.latitude * Math.PI / 180;
  const lat2 = pos2.latitude * Math.PI / 180;
  const dLat = (pos2.latitude - pos1.latitude) * Math.PI / 180;
  const dLon = (pos2.longitude - pos1.longitude) * Math.PI / 180;

  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS * c;
}


function predictPosition(aircraft: Aircraft, timeSeconds: number): Position {
  const distance = aircraft.velocity * timeSeconds;
  const bearing = aircraft.heading * Math.PI / 180;

  const lat1 = aircraft.position.latitude * Math.PI / 180;
  const lon1 = aircraft.position.longitude * Math.PI / 180;

  const angularDistance = distance / EARTH_RADIUS;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing)
  );

  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2)
  );

  return {
    latitude: lat2 * 180 / Math.PI,
    longitude: lon2 * 180 / Math.PI,
    altitude: aircraft.position.altitude + aircraft.verticalRate * timeSeconds
  };
}


function areOnParallelPaths(
  aircraft1: Aircraft,
  aircraft2: Aircraft,
  currentDist: number,
  cpaDist: number
): boolean {

  const headingDiff = Math.abs(aircraft1.heading - aircraft2.heading);
  const normalizedHeadingDiff = Math.min(headingDiff, 360 - headingDiff);
  

  if (normalizedHeadingDiff < 15) {

    const separationChange = cpaDist - currentDist;
    if (separationChange >= -500) { // Separation is maintained or increasing
      return true;
    }
  }
  
  return false;
}


function areDiverging(
  aircraft1: Aircraft,
  aircraft2: Aircraft,
  currentDist: number,
  cpaDist: number
): boolean {
  if (cpaDist > currentDist + 1000) { 
    return true;
  }
  
  const heading1Rad = aircraft1.heading * Math.PI / 180;
  const heading2Rad = aircraft2.heading * Math.PI / 180;
  
  const v1x = aircraft1.velocity * Math.sin(heading1Rad);
  const v1y = aircraft1.velocity * Math.cos(heading1Rad);
  const v2x = aircraft2.velocity * Math.sin(heading2Rad);
  const v2y = aircraft2.velocity * Math.cos(heading2Rad);
  
  const rvx = v2x - v1x;
  const rvy = v2y - v1y;
  
  const lat1 = aircraft1.position.latitude * Math.PI / 180;
  const lon1 = aircraft1.position.longitude * Math.PI / 180;
  const lat2 = aircraft2.position.latitude * Math.PI / 180;
  const lon2 = aircraft2.position.longitude * Math.PI / 180;
  
  const dx = (lon2 - lon1) * Math.cos((lat1 + lat2) / 2) * EARTH_RADIUS;
  const dy = (lat2 - lat1) * EARTH_RADIUS;
  
  const dotProduct = dx * rvx + dy * rvy;
  
  if (dotProduct > 0) {
    return true;
  }
  
  return false;
}

export function calculateCPA(
  aircraft1: Aircraft,
  aircraft2: Aircraft,
  timeHorizon: number = 300,
  coneHalfAngle: number = 15
): { time: number; distance: number; horizontalDistance: number; verticalDistance: number } {
  let minDistance = Infinity;
  let minTime = 0;
  let minHorizontal = 0;
  let minVertical = 0;

  // Account for trajectory uncertainty using cone half angle
  // Only check worst-case scenarios (4 combinations instead of 9)
  const headingCombinations = coneHalfAngle > 0 
    ? [
        [-coneHalfAngle, -coneHalfAngle], // Both at negative extreme
        [coneHalfAngle, coneHalfAngle],     // Both at positive extreme
        [-coneHalfAngle, coneHalfAngle],   // Opposite extremes
        [coneHalfAngle, -coneHalfAngle]    // Opposite extremes
      ]
    : [[0, 0]];

  for (const [headingVar1, headingVar2] of headingCombinations) {
    const modAircraft1 = {
      ...aircraft1,
      heading: ((aircraft1.heading + headingVar1) % 360 + 360) % 360
    };
    const modAircraft2 = {
      ...aircraft2,
      heading: ((aircraft2.heading + headingVar2) % 360 + 360) % 360
    };

    let localMinDistance = Infinity;
    let localMinTime = 0;
    let localMinHorizontal = 0;
    let localMinVertical = 0;

    for (let t = 0; t <= timeHorizon; t += COARSE_CPA_STEP_SECONDS) {
      const pos1 = predictPosition(modAircraft1, t);
      const pos2 = predictPosition(modAircraft2, t);

      const horizontalDist = haversineDistance(pos1, pos2);
      const verticalDist = Math.abs(pos1.altitude - pos2.altitude);
      const totalDist = Math.sqrt(horizontalDist * horizontalDist + verticalDist * verticalDist);

      if (totalDist < localMinDistance) {
        localMinDistance = totalDist;
        localMinTime = t;
        localMinHorizontal = horizontalDist;
        localMinVertical = verticalDist;
      }
    }

    const refineStart = Math.max(0, localMinTime - CPA_REFINE_WINDOW_SECONDS);
    const refineEnd = Math.min(timeHorizon, localMinTime + CPA_REFINE_WINDOW_SECONDS);

    for (let t = refineStart; t <= refineEnd; t += FINE_CPA_STEP_SECONDS) {
      const pos1 = predictPosition(modAircraft1, t);
      const pos2 = predictPosition(modAircraft2, t);

      const horizontalDist = haversineDistance(pos1, pos2);
      const verticalDist = Math.abs(pos1.altitude - pos2.altitude);
      const totalDist = Math.sqrt(horizontalDist * horizontalDist + verticalDist * verticalDist);

      if (totalDist < localMinDistance) {
        localMinDistance = totalDist;
        localMinTime = t;
        localMinHorizontal = horizontalDist;
        localMinVertical = verticalDist;
      }
    }

    if (localMinDistance < minDistance) {
      minDistance = localMinDistance;
      minTime = localMinTime;
      minHorizontal = localMinHorizontal;
      minVertical = localMinVertical;
    }
  }

  return {
    time: minTime,
    distance: minDistance,
    horizontalDistance: minHorizontal,
    verticalDistance: minVertical
  };
}


//ml-based risk adjustment (more conservative)
function calculateMLRiskAdjustment(
  aircraft1: Aircraft,
  aircraft2: Aircraft,
  horizontalSep: number,
  verticalSep: number,
  timeToCPA: number
): number {
  let adjustment = 0;
  const verticalSepThreshold = 1000 * FT_TO_METERS;
  
  const speedDiff = Math.abs(aircraft1.velocity - aircraft2.velocity);
  const avgSpeed = (aircraft1.velocity + aircraft2.velocity) / 2;
  if (avgSpeed > 200 && speedDiff > 100) {
    adjustment += 3;
  }
  
  const isLargeJet1 = aircraft1.type === AircraftType.LARGE_JET || aircraft1.type === AircraftType.SMALL_JET;
  const isLargeJet2 = aircraft2.type === AircraftType.LARGE_JET || aircraft2.type === AircraftType.SMALL_JET;
  const bothHighAltitude = aircraft1.position.altitude > 8000 && aircraft2.position.altitude > 8000;
  
  if (isLargeJet1 && isLargeJet2 && bothHighAltitude) {
    adjustment -= 5;
  } else if ((aircraft1.type === AircraftType.LIGHT_AIRCRAFT || aircraft2.type === AircraftType.LIGHT_AIRCRAFT) && 
             (aircraft1.position.altitude < 3000 || aircraft2.position.altitude < 3000)) {
    adjustment += 3;
  }
  
  const trend1 = getVerticalTrend(aircraft1);
  const trend2 = getVerticalTrend(aircraft2);
  const bothClimbing = trend1 === "CLIMBING" && trend2 === "CLIMBING";
  const bothDescending = trend1 === "DESCENDING" && trend2 === "DESCENDING";
  if ((bothClimbing || bothDescending) && verticalSep < verticalSepThreshold) {
    adjustment += 4;
  }

  const altitudeDelta = aircraft1.position.altitude - aircraft2.position.altitude;
  const relativeVerticalRate = aircraft1.verticalRate - aircraft2.verticalRate;
  const verticalClosureTrend = getVerticalTrendFromVerticalRate(relativeVerticalRate);

  if (verticalClosureTrend !== "LEVEL") {
    if (altitudeDelta * relativeVerticalRate < 0 && verticalSep < verticalSepThreshold * 1.5) {
      adjustment += 4;
    } else if (altitudeDelta * relativeVerticalRate > 0 && verticalSep < verticalSepThreshold) {
      adjustment -= 3;
    }
  }
  
  if (timeToCPA < 30 && horizontalSep < 3000) {
    adjustment += 10;
  }
  
  return adjustment;
}

function calculateRisk(
  horizontalSep: number,
  verticalSep: number,
  timeToCPA: number,
  settings: CollisionSettings,
  aircraft1?: Aircraft,
  aircraft2?: Aircraft
): number {
  const maxHorizontalMeters = settings.maxHorizontalSeparation * NM_TO_METERS;
  const maxVerticalMeters = settings.maxVerticalSeparation * FT_TO_METERS;

  const horizontalRisk = Math.max(0, 1 - horizontalSep / maxHorizontalMeters);
  const verticalRisk = Math.max(0, 1 - verticalSep / maxVerticalMeters);
  
  const combinedRisk = Math.sqrt(horizontalRisk * verticalRisk);
  
  //this prevents 100% warnings for non-critical situations
  let baseRisk = combinedRisk * 60;
  
  const normalizedTime = Math.max(0, Math.min(1, timeToCPA / settings.predictionHorizon));
  const timeFactor = 1 - normalizedTime * 0.5; // Less aggressive time scaling
  
  const distanceFactor = Math.exp(-horizontalSep / (maxHorizontalMeters * 0.5));
  
  let finalRisk = baseRisk * timeFactor * (1 + distanceFactor * 0.3);
  
  if (aircraft1 && aircraft2) {
    const mlAdjustment = calculateMLRiskAdjustment(aircraft1, aircraft2, horizontalSep, verticalSep, timeToCPA);
    finalRisk += mlAdjustment * 0.5;
  }
  
  return Math.min(85, Math.max(0, finalRisk));
}


export function detectCollisions(
  aircraft: Aircraft[],
  settings: CollisionSettings
): CollisionWarning[] {
  const warnings: CollisionWarning[] = [];

  const airborneAircraft = aircraft.filter(a => !a.onGround && a.velocity > 50);

  // Pre-calculate max distances for quick filtering
  const maxHorizontalMeters = settings.maxHorizontalSeparation * NM_TO_METERS;
  const maxVerticalMeters = settings.maxVerticalSeparation * FT_TO_METERS;

  for (let i = 0; i < airborneAircraft.length; i++) {
    for (let j = i + 1; j < airborneAircraft.length; j++) {
      const a1 = airborneAircraft[i];
      const a2 = airborneAircraft[j];

      //skip pairs too far apart
      const currentHorizontalDist = haversineDistance(a1.position, a2.position);
      const currentVerticalDist = Math.abs(a1.position.altitude - a2.position.altitude);
      
      // max travel distance
      const maxTravelDistance = Math.max(a1.velocity, a2.velocity) * settings.predictionHorizon;
      const maxVerticalTravel = Math.abs(a1.verticalRate - a2.verticalRate) * settings.predictionHorizon;
      
      if (currentHorizontalDist > maxHorizontalMeters + maxTravelDistance * 2) {
        continue;
      }
      
      if (currentVerticalDist > maxVerticalMeters + maxVerticalTravel) {
        continue;
      }

      const cpa = calculateCPA(a1, a2, settings.predictionHorizon, settings.coneHalfAngle);

      const horizontalNM = cpa.horizontalDistance / NM_TO_METERS;
      const verticalFt = cpa.verticalDistance / FT_TO_METERS;
      const currentHorizontalMeters = currentHorizontalDist;

      if (areOnParallelPaths(a1, a2, currentHorizontalMeters, cpa.horizontalDistance)) {
        continue; 
      }
      
      if (areDiverging(a1, a2, currentHorizontalMeters, cpa.horizontalDistance)) {
        continue;
      }
      
      //Additional filter: if one aircraft is landing (low altitude, descending) 
      const a1Landing = a1.position.altitude < 2000 && a1.verticalRate < -1;
      const a2Landing = a2.position.altitude < 2000 && a2.verticalRate < -1;
      const altitudeDiff = Math.abs(a1.position.altitude - a2.position.altitude);
      
      if ((a1Landing || a2Landing) && altitudeDiff > 3000) {
        continue;
      }

      if (
        horizontalNM <= settings.maxHorizontalSeparation &&
        verticalFt <= settings.maxVerticalSeparation
      ) {
        const risk = calculateRisk(
          cpa.horizontalDistance, 
          cpa.verticalDistance,    
          cpa.time,                
          settings,
          a1,
          a2
        );
        
        if (risk >= 5) {
          warnings.push({
            aircraft1: a1,
            aircraft2: a2,
            riskPercentage: risk,
            cpaTime: cpa.time,
            cpaDistance: cpa.distance,
            horizontalSeparation: horizontalNM,
            verticalSeparation: verticalFt,
            timeToConflict: cpa.time
          });
        }
      }
    }
  }

  return warnings.sort((a, b) => b.riskPercentage - a.riskPercentage);
}


export function getRiskColor(riskPercentage: number): string {
  if (riskPercentage >= 80) return '#ff0000'; //Critical-Red
  if (riskPercentage >= 50) return '#ff6600'; //High-Orange 
  if (riskPercentage >= 30) return '#ffaa00'; // Medium-Yellow-Orange
  if (riskPercentage >= 10) return '#ffff00'; //Low-Yellow
  return '#88ff00'; // Very Low-Yellow-Green
}


export function formatTimeToConflict(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  
  if (minutes > 0) {
    return `${minutes}m ${secs}s`;
  }
  return `${secs}s`;
}
