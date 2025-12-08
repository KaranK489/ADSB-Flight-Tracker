import { ScatterplotLayer, PathLayer, TextLayer } from '@deck.gl/layers';
import { Aircraft, PredictedTrajectory } from '../types/aircraft';
import { getAircraftColor, getAircraftSize } from '../utils/aircraftUtils';
import { trajectoryToPath } from '../utils/trajectoryUtils';

export function createAircraftLayer(
  aircraft: Aircraft[],
  selectedAircraft: string | null = null,
  onClick?: (info: any) => void
) {
  return new ScatterplotLayer({
    id: 'aircraft-layer',
    data: aircraft,
    pickable: true,
    opacity: 0.8,
    stroked: true,
    filled: true,
    radiusScale: 100,
    radiusMinPixels: 4,
    radiusMaxPixels: 20,
    lineWidthMinPixels: 1,
    
    getPosition: (d: Aircraft) => [
      d.position.longitude,
      d.position.latitude,
      d.position.altitude
    ],
    
    getRadius: (d: Aircraft) => {
      const baseSize = getAircraftSize(d.type);
      return d.icao24 === selectedAircraft ? baseSize * 1.5 : baseSize;
    },
    
    getFillColor: (d: Aircraft) => {
      const color = getAircraftColor(d.type);
      return d.icao24 === selectedAircraft 
        ? [255, 255, 0, 255] // Yellow for selected
        : [...color, 200];
    },
    
    getLineColor: (d: Aircraft) => 
      d.icao24 === selectedAircraft ? [255, 255, 0] : [255, 255, 255],
    
    onClick: onClick,
    
    updateTriggers: {
      getPosition: aircraft.map(a => `${a.icao24}-${a.position.longitude}-${a.position.latitude}`),
      getRadius: selectedAircraft,
      getFillColor: [aircraft.map(a => a.type), selectedAircraft],
    }
  });
}

/**
 * Creates PathLayer for flight trajectories
 */
export function createTrajectoryLayer(
  trajectories: PredictedTrajectory[],
  visible: boolean = true
) {
  return new PathLayer({
    id: 'trajectory-layer',
    data: trajectories,
    pickable: false,
    widthScale: 20,
    widthMinPixels: 2,
    widthMaxPixels: 8,
    visible,
    
    getPath: (d: PredictedTrajectory) => trajectoryToPath(d) as any,
    
    getColor: (d: PredictedTrajectory) => {
      const alpha = Math.floor(d.confidence * 150);
      return [100, 150, 255, alpha]; // Blue with confidence-based transparency
    },
    
    getWidth: (d: PredictedTrajectory) => d.confidence * 2,
    
    updateTriggers: {
      getPath: trajectories.map(t => t.icao24),
    }
  });
}


export function createTrajectoryConeLayer(
  trajectoryCones: PredictedTrajectory[][],
  visible: boolean = true,
  highlightConflicts: boolean = false
) {
  const allConeTrajectories = trajectoryCones.flat();
  
  return new PathLayer({
    id: 'trajectory-cone-layer',
    data: allConeTrajectories,
    pickable: false,
    widthScale: 20,
    widthMinPixels: 2, 
    widthMaxPixels: 6, 
    visible,
    
    getPath: (d: PredictedTrajectory) => trajectoryToPath(d) as any,
    
    getColor: (d: PredictedTrajectory) => {
      const alpha = highlightConflicts ? 255 : Math.floor(d.confidence * 180);
      return [255, 255, 0, alpha]; 
    },
    
    getWidth: (d: PredictedTrajectory) => d.confidence * 2, 
    
    updateTriggers: {
      getPath: allConeTrajectories.map(t => t.icao24),
      getColor: highlightConflicts,
    }
  });
}


export function createFlightPathLayer(
  flightPaths: Map<string, number[][]>,
  visible: boolean = true
) {
  const pathData = Array.from(flightPaths.entries()).map(([icao24, path]) => ({
    icao24,
    path
  }));
  
  return new PathLayer({
    id: 'flight-path-layer',
    data: pathData,
    pickable: false,
    widthScale: 20,
    widthMinPixels: 1,
    widthMaxPixels: 3,
    visible,
    
    getPath: (d: any) => d.path,
    
    getColor: [200, 200, 200, 100],
    
    getWidth: 1,
    
    updateTriggers: {
      getPath: pathData.map(d => d.icao24),
    }
  });
}


export function createLabelLayer(
  aircraft: Aircraft[],
  visible: boolean = true,
  selectedAircraft: string | null = null
) {
  return new TextLayer({
    id: 'label-layer',
    data: aircraft,
    pickable: false,
    visible,
    
    getPosition: (d: Aircraft) => [
      d.position.longitude,
      d.position.latitude,
      d.position.altitude + 200 
    ],
    
    getText: (d: Aircraft) => {
      const callsign = d.callsign.trim() || d.icao24;
      const altitude = Math.round(d.position.altitude * 3.28084 / 100); // Convert to flight level
      return `${callsign}\nFL${altitude}`;
    },
    
    getSize: (d: Aircraft) => 
      d.icao24 === selectedAircraft ? 14 : 11,
    
    getColor: (d: Aircraft) => 
      d.icao24 === selectedAircraft ? [255, 255, 0, 255] : [255, 255, 255, 200],
    
    getAngle: 0,
    getTextAnchor: 'middle',
    getAlignmentBaseline: 'bottom',
    fontFamily: 'Monaco, monospace',
    fontWeight: 'bold',
    outlineWidth: 2,
    outlineColor: [0, 0, 0, 255],
    
    updateTriggers: {
      getText: aircraft.map(a => `${a.callsign}-${a.position.altitude}`),
      getSize: selectedAircraft,
      getColor: selectedAircraft,
    }
  });
}
