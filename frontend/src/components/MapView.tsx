import React, { useState, useEffect, useMemo, useCallback } from "react";
import Map from "react-map-gl";
import { DeckGL } from "@deck.gl/react";
import { MapViewState, LinearInterpolator } from "@deck.gl/core";
import {
  Aircraft,
  PredictedTrajectory,
  AircraftFilter,
} from "../types/aircraft";
import {
  createAircraftLayer,
  createTrajectoryConeLayer,
  createFlightPathLayer,
  createLabelLayer,
  createVerticalTrendLayer,
} from "./AircraftLayers";
import {
  filterAircraft,
  getVerticalTrend,
  getVerticalTrendArrow,
  isInBounds,
} from "../utils/aircraftUtils";
import { generateTrajectoryCone } from "../utils/trajectoryUtils";
import { defaultTheme } from "../config/markerTheme";
import { MAP_CONFIG } from "../config/constants";
import { calculateRadiusFromZoom } from "../utils/mapboxUtils";

interface MapViewProps {
  aircraft: Aircraft[];
  flightPaths: Map<string, number[][]>;
  filter: AircraftFilter;
  showLabels: boolean;
  showTrajectories: boolean;
  showFlightPaths: boolean;
  mapboxToken: string;
  onAircraftSelect?: (aircraft: Aircraft | null) => void;
  highlightedAircraft?: Set<string>;
  selectedAircraftId?: string | null;
  onViewStateChange?: (
    center: { latitude: number; longitude: number },
    radius: number
  ) => void;
  centerOn?: { latitude: number; longitude: number; zoom?: number } | null;
  onMapClick?: () => void;
}

const INITIAL_VIEW_STATE: MapViewState = {
  longitude: MAP_CONFIG.DEFAULT_CENTER.longitude,
  latitude: MAP_CONFIG.DEFAULT_CENTER.latitude,
  zoom: MAP_CONFIG.DEFAULT_ZOOM,
  pitch: MAP_CONFIG.DEFAULT_PITCH,
  bearing: MAP_CONFIG.DEFAULT_BEARING,
};

export const MapView: React.FC<MapViewProps> = ({
  aircraft,
  flightPaths,
  filter,
  showLabels,
  showTrajectories,
  showFlightPaths,
  mapboxToken,
  onAircraftSelect,
  highlightedAircraft = new Set(),
  selectedAircraftId: externalSelectedAircraftId,
  onViewStateChange,
  centerOn,
  onMapClick,
}) => {
  const [viewState, setViewState] = useState<MapViewState>(INITIAL_VIEW_STATE);
  const [internalSelectedAircraft, setInternalSelectedAircraft] = useState<
    string | null
  >(null);
  const [viewBounds, setViewBounds] = useState({
    north: 90,
    south: -90,
    east: 180,
    west: -180,
  });

  // Use external selectedAircraftId if provided, otherwise use internal state
  const selectedAircraft =
    externalSelectedAircraftId !== undefined
      ? externalSelectedAircraftId
      : internalSelectedAircraft;

  // Sync internal state when external selection changes
  useEffect(() => {
    if (externalSelectedAircraftId !== undefined) {
      setInternalSelectedAircraft(externalSelectedAircraftId);
    }
  }, [externalSelectedAircraftId]);

  // Handle external centering request
  useEffect(() => {
    if (centerOn) {
      setViewState((prev) => ({
        ...prev,
        longitude: centerOn.longitude,
        latitude: centerOn.latitude,
        zoom: centerOn.zoom ?? prev.zoom,
        transitionDuration: 1000, // Smooth transition
        transitionInterpolator: new LinearInterpolator(),
      }));
    }
  }, [centerOn]);

  const updateViewBounds = useCallback((viewState: MapViewState) => {
    const { longitude, latitude, zoom } = viewState;

    const latRange = 180 / Math.pow(2, zoom);
    const lonRange = 360 / Math.pow(2, zoom);

    setViewBounds({
      north: Math.min(90, latitude + latRange),
      south: Math.max(-90, latitude - latRange),
      east: Math.min(180, longitude + lonRange),
      west: Math.max(-180, longitude - lonRange),
    });
  }, []);

  useEffect(() => {
    updateViewBounds(viewState);

    // Calculate and notify parent of center and radius changes
    if (onViewStateChange) {
      const center = {
        latitude: viewState.latitude,
        longitude: viewState.longitude,
      };
      const radius = calculateRadiusFromZoom(
        viewState.zoom,
        viewState.latitude
      );
      onViewStateChange(center, radius);
    }
  }, [viewState, updateViewBounds, onViewStateChange]);

  const visibleAircraft = useMemo(() => {
    const inBoundsAircraft = aircraft.filter((a) => isInBounds(a, viewBounds));

    return filterAircraft(inBoundsAircraft, filter);
  }, [aircraft, viewBounds, filter]);

  const trajectories = useMemo(() => {
    if (!showTrajectories) return [];

    const aircraftToPredict = selectedAircraft
      ? visibleAircraft.filter((a) => a.icao24 === selectedAircraft)
      : visibleAircraft.slice(0, 20);

    return aircraftToPredict
      .filter((a) => !a.onGround && a.velocity > 50)
      .map((a) => generateTrajectoryCone(a, 120, 30)) // Reduced from 300 to 120 seconds (2 minutes instead of 5)
      .flat();
  }, [visibleAircraft, showTrajectories, selectedAircraft]);

  const handleAircraftClick = useCallback(
    (info: any) => {
      if (info.object) {
        const aircraft = info.object as Aircraft;
        setInternalSelectedAircraft(aircraft.icao24);
        onAircraftSelect?.(aircraft);
      } else {
        // Clicked on empty map space
        setInternalSelectedAircraft(null);
        onAircraftSelect?.(null);
        onMapClick?.(); // Notify parent that map was clicked
      }
    },
    [onAircraftSelect, onMapClick]
  );

  const layers = useMemo(() => {
    const layerList = [];

    if (showFlightPaths) {
      // layerList.push(createFlightPathLayer(flightPaths, showFlightPaths));
      layerList.push(createFlightPathLayer(flightPaths, showFlightPaths, selectedAircraft));
    }

    if (showTrajectories && trajectories.length > 0) {
      const trajectoryGroups: { [key: string]: PredictedTrajectory[] } = {};
      trajectories.forEach((t) => {
        if (!trajectoryGroups[t.icao24]) {
          trajectoryGroups[t.icao24] = [];
        }
        trajectoryGroups[t.icao24].push(t);
      });

      const cones = Object.values(trajectoryGroups) as PredictedTrajectory[][];
      layerList.push(createTrajectoryConeLayer(cones, showTrajectories, false));
    }

    layerList.push(
      createAircraftLayer(
        visibleAircraft,
        selectedAircraft,
        highlightedAircraft,
        handleAircraftClick
      )
    );

    layerList.push(
      createVerticalTrendLayer(
        visibleAircraft,
        selectedAircraft,
        highlightedAircraft
      )
    );

    if (showLabels) {
      layerList.push(
        createLabelLayer(
          visibleAircraft,
          showLabels,
          selectedAircraft,
          highlightedAircraft,
          handleAircraftClick
        )
      );
    }

    return layerList;
  }, [
    visibleAircraft,
    flightPaths,
    trajectories,
    selectedAircraft,
    highlightedAircraft,
    showLabels,
    showTrajectories,
    showFlightPaths,
    handleAircraftClick,
  ]);

  const handleViewStateChange = useCallback(
    ({ viewState: newViewState }: any) => {
      setViewState(newViewState);
    },
    []
  );

  const handleDeckClick = useCallback(
    (info: any) => {
      // If clicking on empty space (no object), notify parent
      if (!info.object) {
        onMapClick?.();
      }
    },
    [onMapClick]
  );

  return (
    <DeckGL
      viewState={viewState}
      onViewStateChange={handleViewStateChange}
      controller={true}
      layers={layers}
      onClick={handleDeckClick}
      getTooltip={({ object }: any) => {
        if (object && object.icao24) {
          const aircraft = object as Aircraft;
          const theme = defaultTheme;
          const altitudeFt = Math.round(aircraft.position.altitude * 3.28084);
          const speedKts = Math.round(aircraft.velocity * 1.94384);
          const verticalTrend = getVerticalTrend(aircraft);
          const verticalArrow = getVerticalTrendArrow(verticalTrend);
          return {
            html: `
              <div style="background: ${
                theme.tooltip.background
              }; padding: 8px; border-radius: 4px; color: ${
              theme.tooltip.text
            }; font-family: monospace; font-size: 12px; border: 1px solid ${
              theme.tooltip.border
            };">
                <strong>${
                  aircraft.callsign.trim() || aircraft.icao24
                }</strong><br/>
                Type: ${aircraft.type}<br/>
                Altitude: ${altitudeFt} ft<br/>
                Speed: ${speedKts} kts<br/>
                Heading: ${Math.round(aircraft.heading)}°<br/>
                Trend: ${verticalArrow} ${verticalTrend}<br/>
                ${
                  aircraft.onGround
                    ? `<span style="color: ${theme.tooltip.status.onGround};">ON GROUND</span>`
                    : `<span style="color: ${theme.tooltip.status.airborne};">AIRBORNE</span>`
                }
              </div>
            `,
            style: {
              backgroundColor: "transparent",
              padding: "0",
            },
          };
        }
        return null;
      }}
    >
      <Map
        mapboxAccessToken={mapboxToken}
        mapStyle="mapbox://styles/mapbox/satellite-streets-v12"
        style={{ width: "100%", height: "100%", opacity: 0.4 }}
        terrain={{ source: "mapbox-dem", exaggeration: 1.5 }}
        projection={{ name: "globe" }}
        fog={{
          range: [0.8, 8],
          color: "#0a0a0a",
          "horizon-blend": 0.05,
        }}
      />
    </DeckGL>
  );
};

export default MapView;
