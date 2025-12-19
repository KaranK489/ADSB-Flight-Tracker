import { ScatterplotLayer, PathLayer, TextLayer } from "@deck.gl/layers";
import { Aircraft, PredictedTrajectory } from "../types/aircraft";
import {
  applyVerticalTrendTint,
  getAircraftColor,
  getAircraftSize,
  getVerticalTrend,
  getVerticalTrendArrow,
  getVerticalTrendColor,
} from "../utils/aircraftUtils";
import { trajectoryToPath } from "../utils/trajectoryUtils";
import { defaultTheme } from "../config/markerTheme";

export function createAircraftLayer(
  aircraft: Aircraft[],
  selectedAircraft: string | null = null,
  highlightedAircraft: Set<string> = new Set(),
  onClick?: (info: any) => void
) {
  const theme = defaultTheme;

  return new ScatterplotLayer({
    id: "aircraft-layer",
    data: aircraft,
    pickable: true,
    opacity: theme.aircraft.opacity.default,
    stroked: true,
    filled: true,
    radiusScale: 100,
    radiusMinPixels: 4,
    radiusMaxPixels: 20,
    lineWidthMinPixels: 1,

    getPosition: (d: Aircraft) => [
      d.position.longitude,
      d.position.latitude,
      d.position.altitude,
    ],

    getRadius: (d: Aircraft) => {
      const baseSize = getAircraftSize(d.type);
      if (highlightedAircraft.has(d.icao24)) {
        return baseSize * 2.0;
      }
      return d.icao24 === selectedAircraft ? baseSize * 1.5 : baseSize;
    },

    getFillColor: (d: Aircraft) => {
      if (highlightedAircraft.has(d.icao24)) {
        return [...theme.aircraft.stroke.highlighted, 255];
      }
      const baseColor =
        d.icao24 === selectedAircraft
          ? theme.aircraft.stroke.selected
          : getAircraftColor(d.type);
      const color = applyVerticalTrendTint(baseColor, getVerticalTrend(d));
      const opacity =
        d.icao24 === selectedAircraft
          ? Math.floor(theme.aircraft.opacity.selected * 255)
          : Math.floor(theme.aircraft.opacity.default * 255);
      return [...color, opacity];
    },

    getLineColor: (d: Aircraft) => {
      if (highlightedAircraft.has(d.icao24)) {
        return theme.aircraft.stroke.highlighted;
      }
      return d.icao24 === selectedAircraft
        ? theme.aircraft.stroke.selected
        : theme.aircraft.stroke.default;
    },

    getLineWidth: (d: Aircraft) => {
      if (highlightedAircraft.has(d.icao24)) {
        return 3;
      }
      return d.icao24 === selectedAircraft ? 2 : 1;
    },

    onClick: onClick,

    updateTriggers: {
      getPosition: aircraft.map(
        (a) => `${a.icao24}-${a.position.longitude}-${a.position.latitude}`
      ),
      getRadius: [selectedAircraft, Array.from(highlightedAircraft).join(",")],
      getFillColor: [
        aircraft.map((a) => `${a.type}-${a.verticalRate}`),
        selectedAircraft,
        Array.from(highlightedAircraft).join(","),
      ],
      getLineColor: [
        selectedAircraft,
        Array.from(highlightedAircraft).join(","),
      ],
    },
  });
}

export function createVerticalTrendLayer(
  aircraft: Aircraft[],
  selectedAircraft: string | null = null,
  highlightedAircraft: Set<string> = new Set()
) {
  const theme = defaultTheme;

  return new TextLayer({
    id: "vertical-trend-layer",
    data: aircraft,
    pickable: false,
    visible: true,

    getPosition: (d: Aircraft) => [
      d.position.longitude,
      d.position.latitude,
      d.position.altitude + 120,
    ],

    getText: (d: Aircraft) => getVerticalTrendArrow(getVerticalTrend(d)),

    getSize: (d: Aircraft) => {
      if (highlightedAircraft.has(d.icao24)) {
        return theme.label.font.sizes.highlighted - 2;
      }
      return d.icao24 === selectedAircraft
        ? theme.label.font.sizes.selected - 2
        : theme.label.font.sizes.default - 2;
    },

    getColor: (d: Aircraft) => [
      ...getVerticalTrendColor(getVerticalTrend(d)),
      230,
    ],

    getAngle: 0,
    getTextAnchor: "middle",
    getAlignmentBaseline: "bottom",
    fontFamily: theme.label.font.family,
    fontWeight: theme.label.font.weight,
    outlineWidth: theme.label.outline.width,
    outlineColor: theme.label.outline.color,

    updateTriggers: {
      getText: aircraft.map((a) => `${a.icao24}-${a.verticalRate}`),
      getSize: [selectedAircraft, Array.from(highlightedAircraft).join(",")],
      getColor: aircraft.map((a) => a.verticalRate),
    },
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
    id: "trajectory-layer",
    data: trajectories,
    pickable: false,
    widthScale: 20,
    widthMinPixels: 5,
    widthMaxPixels: 10,
    visible,

    getPath: (d: PredictedTrajectory) => trajectoryToPath(d) as any,

    getColor: (d: PredictedTrajectory) => {
      const alpha = Math.floor(d.confidence * 150);
      return [100, 150, 255, alpha]; // Blue with confidence-based transparency
    },

    getWidth: (d: PredictedTrajectory) => d.confidence * 2,

    updateTriggers: {
      getPath: trajectories.map((t) => t.icao24),
    },
  });
}

export function createTrajectoryConeLayer(
  trajectoryCones: PredictedTrajectory[][],
  visible: boolean = true,
  highlightConflicts: boolean = false
) {
  const theme = defaultTheme;
  const allConeTrajectories = trajectoryCones.flat();

  return new PathLayer({
    id: "trajectory-cone-layer",
    data: allConeTrajectories,
    pickable: false,
    widthScale: 30,
    widthMinPixels: 5,
    widthMaxPixels: 5,
    visible,

    getPath: (d: PredictedTrajectory) => trajectoryToPath(d) as any,

    getColor: (d: PredictedTrajectory) => {
      // Make trajectories more visible with higher opacity
      const alpha = highlightConflicts
        ? 255
        : Math.max(200, Math.floor(d.confidence * 255)); // Minimum 200 alpha for visibility
      return [
        theme.trajectory.cone[0],
        theme.trajectory.cone[1],
        theme.trajectory.cone[2],
        alpha,
      ];
    },

    getWidth: (d: PredictedTrajectory) => Math.max(1, d.confidence * 2), // Thicker lines, minimum 3

    updateTriggers: {
      getPath: allConeTrajectories.map((t) => t.icao24),
      getColor: highlightConflicts,
    },
  });
}

export function createFlightPathLayer(
  flightPaths: Map<string, number[][]>,
  visible: boolean = true,
  selectedAircraft: string | null = null
) {
  const theme = defaultTheme;
  const pathData = Array.from(flightPaths.entries()).map(([icao24, path]) => ({
    icao24,
    path,
  }));

  return new PathLayer({
    id: "flight-path-layer",
    data: pathData,
    pickable: false,
    widthScale: 20,
    widthMinPixels: 1,
    widthMaxPixels: 3,
    visible,

    getPath: (d: any) => d.path,

    // getColor: theme.trajectory.path,

    getColor: (d: any) => {
      return d.icao24 === selectedAircraft
        ? theme.trajectory.pathSelected
        : theme.trajectory.path;
    },

    // getWidth: 1,

    getWidth: (d: any) => {
      // Make selected path slightly thicker
      return d.icao24 === selectedAircraft ? 5 : 1;
    },

    updateTriggers: {
      getPath: pathData.map((d) => d.icao24),
      getColor: selectedAircraft,
    },
  });
}

export function createLabelLayer(
  aircraft: Aircraft[],
  visible: boolean = true,
  selectedAircraft: string | null = null,
  highlightedAircraft: Set<string> = new Set(),
  onClick?: (info: any) => void
) {
  const theme = defaultTheme;

  return new TextLayer({
    id: "label-layer",
    data: aircraft,
    pickable: true,
    visible,

    getPosition: (d: Aircraft) => [
      d.position.longitude,
      d.position.latitude,
      d.position.altitude + 200,
    ],

    getText: (d: Aircraft) => {
      const callsign = d.callsign.trim() || d.icao24;
      const altitude = Math.round((d.position.altitude * 3.28084) / 100);
      return `${callsign}\nFL${altitude}`;
    },

    getSize: (d: Aircraft) => {
      if (highlightedAircraft.has(d.icao24)) {
        return theme.label.font.sizes.highlighted;
      }
      return d.icao24 === selectedAircraft
        ? theme.label.font.sizes.selected
        : theme.label.font.sizes.default;
    },

    getColor: (d: Aircraft) => {
      if (highlightedAircraft.has(d.icao24)) {
        return theme.label.color.highlighted;
      }
      return d.icao24 === selectedAircraft
        ? theme.label.color.selected
        : theme.label.color.default;
    },

    getAngle: 0,
    getTextAnchor: "middle",
    getAlignmentBaseline: "bottom",
    fontFamily: theme.label.font.family,
    fontWeight: theme.label.font.weight,
    outlineWidth: theme.label.outline.width,
    outlineColor: theme.label.outline.color,

    onClick: onClick,

    updateTriggers: {
      getText: aircraft.map((a) => `${a.callsign}-${a.position.altitude}`),
      getSize: [selectedAircraft, Array.from(highlightedAircraft).join(",")],
      getColor: [selectedAircraft, Array.from(highlightedAircraft).join(",")],
    },
  });
}
