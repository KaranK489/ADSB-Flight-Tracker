import { useState, useEffect, useCallback, useRef } from "react";
import { Map as MapIcon, Loader2, Settings, Radio, X } from "lucide-react";
import "./App.css";
import MapView from "./components/MapView";
import CollisionWarningsPanel from "./components/CollisionWarningsPanel";
import CollisionSettingsPanel from "./components/CollisionSettingsPanel";
import { RecordingPanel } from "./components/RecordingPanel";
import { PlaybackControls } from "./components/PlaybackControls";
import { BackendErrorScreen } from "./components/BackendErrorScreen";
import { Aircraft, AircraftType } from "./types/aircraft";
import {
  detectCollisions,
  CollisionWarning,
  CollisionSettings,
} from "./utils/collisionDetection";
import { sessionRecorder, RecordedSession } from "./utils/sessionRecorder";
import { sessionPlayer } from "./utils/sessionPlayer";
import { fetchAircraftFromBackend } from "./utils/apiUtils";
import {
  validateMapboxToken,
  calculateRadiusFromZoom,
  calculateMidpoint,
  haversineDistance,
  calculateZoomFromRadius,
  calculateBoundsFromCenterAndRadius,
} from "./utils/mapboxUtils";
import {
  MAPBOX_CONFIG,
  BACKEND_CONFIG,
  COLLISION_DEFAULTS,
  AIRCRAFT_TYPE_DEFAULTS,
  DISPLAY_CONFIG,
  MAP_CONFIG,
} from "./config/constants";

const MAPBOX_TOKEN =
  import.meta.env.VITE_MAPBOX_TOKEN || MAPBOX_CONFIG.DEFAULT_TOKEN;
const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL || BACKEND_CONFIG.DEFAULT_URL;

type GeofenceEventType = "ENTER" | "EXIT";

type GeofenceAlert = {
  id: string;
  type: GeofenceEventType;
  icao24: string;
  callsign?: string;
  at: number;
  distanceMeters: number;
};

function App() {
  const [mapboxError, setMapboxError] = useState<{ message: string } | null>(
    null
  );
  const [isCheckingMapbox, setIsCheckingMapbox] = useState(true);
  const [backendError, setBackendError] = useState<{ message: string } | null>(
    null
  );
  const [isCheckingConnection, setIsCheckingConnection] = useState(false);
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [flightPaths, setFlightPaths] = useState<Map<string, number[][]>>(
    new Map()
  );
  const [selectedTypes, setSelectedTypes] = useState<Set<AircraftType>>(
    new Set(
      AIRCRAFT_TYPE_DEFAULTS.map(
        (type) => AircraftType[type as keyof typeof AircraftType]
      )
    )
  );
  const [showLabels, setShowLabels] = useState(true);
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [showFlightPaths, setShowFlightPaths] = useState(true);
  const [selectedAircraft, setSelectedAircraft] = useState<Aircraft | null>(
    null
  );
  const [collisionWarnings, setCollisionWarnings] = useState<
    CollisionWarning[]
  >([]);
  const [selectedWarning, setSelectedWarning] =
    useState<CollisionWarning | null>(null);
  const [collisionSettings, setCollisionSettings] = useState<CollisionSettings>(
    {
      maxHorizontalSeparation: COLLISION_DEFAULTS.maxHorizontalSeparation,
      maxVerticalSeparation: COLLISION_DEFAULTS.maxVerticalSeparation,
      predictionHorizon: COLLISION_DEFAULTS.predictionHorizon,
      coneHalfAngle: COLLISION_DEFAULTS.coneHalfAngle,
      distanceSensitivity: COLLISION_DEFAULTS.distanceSensitivity,
      timeSensitivity: COLLISION_DEFAULTS.timeSensitivity,
    }
  );
  const [isReplayMode, setIsReplayMode] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isRecordingOpen, setIsRecordingOpen] = useState(false);
  const [mapCenter, setMapCenter] = useState<{
    latitude: number;
    longitude: number;
  }>(MAP_CONFIG.DEFAULT_CENTER);
  const [mapRadius, setMapRadius] = useState<number>(
    calculateRadiusFromZoom(
      MAP_CONFIG.DEFAULT_ZOOM,
      MAP_CONFIG.DEFAULT_CENTER.latitude
    )
  );
  const [highlightedAircraft, setHighlightedAircraft] = useState<Set<string>>(
    new Set()
  );
  const [mapCenterTarget, setMapCenterTarget] = useState<{
    latitude: number;
    longitude: number;
    zoom?: number;
  } | null>(null);

  const [geofenceAlerts, setGeofenceAlerts] = useState<GeofenceAlert[]>([]);
  const prevInsideRef = useRef<Map<string, boolean>>(new Map());
  const MAX_GEOFENCE_ALERTS = 200;

  const [searchQuery, setSearchQuery] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);

  const normalizeSearch = (value: string) =>
    value.trim().toLowerCase().replace(/\s+/g, "");

  const findAircraftByQuery = (query: string, list: Aircraft[]) => {
    const q = normalizeSearch(query);
    if (!q) return null;

    const exact = list.find((ac) => {
      const icao = normalizeSearch(ac.icao24);
      const cs = normalizeSearch(ac.callsign || "");
      return q === icao || q === cs;
    });
    if (exact) return exact;

    const partial = list.find((ac) => {
      const icao = normalizeSearch(ac.icao24);
      const cs = normalizeSearch(ac.callsign || "");
      return icao.includes(q) || cs.includes(q);
    });

    return partial || null;
  };

  const handleSearchSubmit = useCallback(() => {
    const match = findAircraftByQuery(searchQuery, aircraft);

    if (!match) {
      setSearchError("No matching aircraft found (try callsign or ICAO24).");
      return;
    }

    setSearchError(null);
    setSelectedAircraft(match);

    setSelectedTypes((prev) => {
      if (prev.has(match.type)) return prev;
      const updated = new Set(prev);
      updated.add(match.type);
      return updated;
    });
  }, [searchQuery, aircraft]);

  useEffect(() => {
    if (searchError && searchQuery.trim().length > 0) setSearchError(null);
  }, [searchQuery, searchError]);

  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const haversineMeters = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number
  ): number => {
    const earthRadiusMeters = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * earthRadiusMeters * Math.asin(Math.sqrt(a));
  };

  // Check Mapbox token on mount (before checking backend)
  useEffect(() => {
    const checkMapboxToken = async () => {
      setIsCheckingMapbox(true);
      setMapboxError(null);

      try {
        const validation = await validateMapboxToken(MAPBOX_TOKEN);

        if (!validation.isValid) {
          setMapboxError({
            message: validation.error || "Invalid Mapbox token",
          });
          setIsCheckingMapbox(false);
          return;
        }

        setIsCheckingMapbox(false);
        setMapboxError(null);
      } catch (error: any) {
        setMapboxError({
          message: error.message || "Failed to validate Mapbox token",
        });
        setIsCheckingMapbox(false);
        console.error("Mapbox token validation failed:", error);
      }
    };

    checkMapboxToken();
  }, []);

  // Check backend connection on mount (only after Mapbox validation passes)
  useEffect(() => {
    if (mapboxError || isCheckingMapbox) return;

    const checkBackendConnection = async () => {
      setIsCheckingConnection(true);
      setBackendError(null);

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(
          () => controller.abort(),
          BACKEND_CONFIG.CONNECTION_TIMEOUT
        );

        const response = await fetch(
          `${BACKEND_URL}/api/aircraft?lamin=${BACKEND_CONFIG.DEFAULT_BOUNDS.minLat}&lamax=${BACKEND_CONFIG.DEFAULT_BOUNDS.maxLat}&lomin=${BACKEND_CONFIG.DEFAULT_BOUNDS.minLon}&lomax=${BACKEND_CONFIG.DEFAULT_BOUNDS.maxLon}`,
          {
            signal: controller.signal,
            method: "GET",
          }
        );

        clearTimeout(timeoutId);

        if (!response.ok) {
          throw new Error(
            `Backend returned ${response.status} ${response.statusText}`
          );
        }

        setIsCheckingConnection(false);
        setBackendError(null);
      } catch (error: any) {
        const errorMessage =
          error.name === "AbortError"
            ? `Connection timeout - backend did not respond within ${
                BACKEND_CONFIG.CONNECTION_TIMEOUT / 1000
              } seconds`
            : error.message || "Failed to connect to backend";

        setIsCheckingConnection(false);
        setBackendError({ message: errorMessage });
        console.error("Backend connection failed:", error);
      }
    };

    checkBackendConnection();
  }, [mapboxError, isCheckingMapbox]);

  const handleRetryMapbox = useCallback(async () => {
    setIsCheckingMapbox(true);
    setMapboxError(null);

    try {
      const validation = await validateMapboxToken(MAPBOX_TOKEN);

      if (!validation.isValid) {
        setMapboxError({ message: validation.error || "Invalid Mapbox token" });
        setIsCheckingMapbox(false);
        return;
      }

      setIsCheckingMapbox(false);
      setMapboxError(null);
    } catch (error: any) {
      setMapboxError({
        message: error.message || "Failed to validate Mapbox token",
      });
      setIsCheckingMapbox(false);
    }
  }, []);

  const handleRetryConnection = useCallback(async () => {
    setIsCheckingConnection(true);
    setBackendError(null);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        BACKEND_CONFIG.CONNECTION_TIMEOUT
      );

      const response = await fetch(
        `${BACKEND_URL}/api/aircraft?lamin=${BACKEND_CONFIG.DEFAULT_BOUNDS.minLat}&lamax=${BACKEND_CONFIG.DEFAULT_BOUNDS.maxLat}&lomin=${BACKEND_CONFIG.DEFAULT_BOUNDS.minLon}&lomax=${BACKEND_CONFIG.DEFAULT_BOUNDS.maxLon}`,
        {
          signal: controller.signal,
          method: "GET",
        }
      );

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(
          `Backend returned ${response.status} ${response.statusText}`
        );
      }

      setIsCheckingConnection(false);
      setBackendError(null);
    } catch (error: any) {
      const errorMessage =
        error.name === "AbortError"
          ? `Connection timeout - backend did not respond within ${
              BACKEND_CONFIG.CONNECTION_TIMEOUT / 1000
            } seconds`
          : error.message || "Failed to connect to backend";

      setIsCheckingConnection(false);
      setBackendError({ message: errorMessage });
    }
  }, []);

  // Initialize IndexedDB on mount
  useEffect(() => {
    sessionRecorder.initDB().catch(console.error);
  }, []);

  useEffect(() => {
    if (backendError || isCheckingConnection || isReplayMode) return;

    const fetchAircraftData = async () => {
      try {
        // Use the current map center and radius to request only aircraft
        // within (approximately) the visible map region.
        const radiusKm = mapRadius;
        const bounds = calculateBoundsFromCenterAndRadius(
          { latitude: mapCenter.latitude, longitude: mapCenter.longitude },
          radiusKm
        );

        const liveAircraft = await fetchAircraftFromBackend(BACKEND_URL, {
          minLat: bounds.minLat,
          maxLat: bounds.maxLat,
          minLon: bounds.minLon,
          maxLon: bounds.maxLon,
        });
        setAircraft(liveAircraft);

        // Update flight paths
        updateFlightPaths(liveAircraft);

        // Detect collisions (only usable aircraft)
        const usableAircraft = liveAircraft.filter(
          (ac) =>
            Number.isFinite(ac.position.latitude) &&
            Number.isFinite(ac.position.longitude) &&
            Number.isFinite(ac.position.altitude)
        );

        const warnings = detectCollisions(usableAircraft, collisionSettings);
        setCollisionWarnings(warnings);

        const centerLat = mapCenter.latitude;
        const centerLon = mapCenter.longitude;
        // mapRadius is stored in kilometers; convert to meters for distance checks.
        const radiusMeters = mapRadius * 1000;

        setGeofenceAlerts((prevAlerts) => {
          const nextAlerts = [...prevAlerts];
          const prevInside = prevInsideRef.current;

          for (const ac of usableAircraft) {
            const acLat = ac.position.latitude;
            const acLon = ac.position.longitude;

            const distanceMeters = haversineMeters(
              centerLat,
              centerLon,
              acLat,
              acLon
            );
            const isInside = distanceMeters <= radiusMeters;

            const wasInside = prevInside.get(ac.icao24);

            if (wasInside === undefined) {
              prevInside.set(ac.icao24, isInside);
              continue;
            }

            if (wasInside !== isInside) {
              prevInside.set(ac.icao24, isInside);

              nextAlerts.unshift({
                id: `${Date.now()}-${ac.icao24}-${isInside ? "ENTER" : "EXIT"}`,
                type: isInside ? "ENTER" : "EXIT",
                icao24: ac.icao24,
                callsign: ac.callsign?.trim() || undefined,
                at: Date.now(),
                distanceMeters,
              });
            }
          }

          const seen = new Set(usableAircraft.map((ac) => ac.icao24));
          for (const key of prevInside.keys()) {
            if (!seen.has(key)) prevInside.delete(key);
          }

          if (nextAlerts.length > MAX_GEOFENCE_ALERTS) {
            nextAlerts.length = MAX_GEOFENCE_ALERTS;
          }

          return nextAlerts;
        });

        // Record snapshot if recording
        const recordingStatus = sessionRecorder.getRecordingStatus();
        if (recordingStatus.isRecording) {
          sessionRecorder.recordSnapshot(liveAircraft, warnings);
        }
      } catch (error) {
        console.error("Error fetching aircraft data:", error);
        setBackendError({
          message:
            error instanceof Error
              ? error.message
              : "Failed to fetch aircraft data",
        });
      }
    };

    fetchAircraftData();

    const interval = setInterval(
      fetchAircraftData,
      import.meta.env.VITE_AIRCRAFT_UPDATE_INTERVAL
        ? parseInt(import.meta.env.VITE_AIRCRAFT_UPDATE_INTERVAL)
        : 10000
    );

    return () => clearInterval(interval);
  }, [
    collisionSettings,
    isReplayMode,
    backendError,
    isCheckingConnection,
    mapCenter,
    mapRadius,
  ]);

  const updateFlightPaths = (aircraftData: Aircraft[]) => {
    const maxPoints = import.meta.env.VITE_MAX_FLIGHT_PATH_POINTS
      ? parseInt(import.meta.env.VITE_MAX_FLIGHT_PATH_POINTS, 10)
      : 50;

    setFlightPaths((prev) => {
      const updated = new Map(prev);

      aircraftData.forEach((ac) => {
        const existingPath = updated.get(ac.icao24) || [];
        const newPoint: number[] = [
          ac.position.longitude,
          ac.position.latitude,
          ac.position.altitude,
        ];

        const updatedPath = [...existingPath, newPoint].slice(-maxPoints);
        updated.set(ac.icao24, updatedPath);
      });

      return updated;
    });
  };

  const handleTypeToggle = useCallback((type: AircraftType) => {
    setSelectedTypes((prev) => {
      const updated = new Set(prev);
      if (updated.has(type)) {
        updated.delete(type);
      } else {
        updated.add(type);
      }
      return updated;
    });
  }, []);

  const handleAircraftSelect = useCallback((aircraft: Aircraft | null) => {
    setSelectedAircraft(aircraft);
  }, []);

  const handleMapClick = useCallback(() => {
    // Clear selected warning when clicking on map
    setSelectedWarning(null);
  }, []);

  const handleMapViewStateChange = useCallback(
    (center: { latitude: number; longitude: number }, radius: number) => {
      setMapCenter(center);
      setMapRadius(radius);
    },
    []
  );

  // Handle warning selection: highlight aircraft and center map
  useEffect(() => {
    if (selectedWarning) {
      // Highlight the two aircraft involved in the collision
      const aircraftIds = new Set([
        selectedWarning.aircraft1.icao24,
        selectedWarning.aircraft2.icao24,
      ]);
      setHighlightedAircraft(aircraftIds);

      // Calculate midpoint between the two aircraft
      const midpoint = calculateMidpoint(
        selectedWarning.aircraft1.position,
        selectedWarning.aircraft2.position
      );

      // Calculate actual current distance between the two aircraft positions
      const currentDistanceMeters = haversineDistance(
        selectedWarning.aircraft1.position,
        selectedWarning.aircraft2.position
      );

      // Add padding to ensure both aircraft are visible (use 2.5x the distance for comfortable padding)
      const targetRadiusMeters = currentDistanceMeters * 2.5;
      const targetRadiusKm = targetRadiusMeters / 1000;

      // Calculate zoom level to show this radius
      const zoom = calculateZoomFromRadius(targetRadiusKm, midpoint.latitude);

      // Clamp zoom to reasonable bounds
      const clampedZoom = Math.max(8, Math.min(15, zoom));

      setMapCenterTarget({
        latitude: midpoint.latitude,
        longitude: midpoint.longitude,
        zoom: clampedZoom,
      });
    } else {
      // Clear highlighting when no warning is selected
      setHighlightedAircraft(new Set());
      setMapCenterTarget(null);
    }
  }, [selectedWarning]);

  const handleLoadSession = useCallback((session: RecordedSession | null) => {
    if (session) {
      setIsReplayMode(true);
      sessionPlayer.loadSession(session);

      sessionPlayer.onSnapshot((replayAircraft, replayWarnings) => {
        setAircraft(replayAircraft);
        setCollisionWarnings(replayWarnings);
        updateFlightPaths(replayAircraft);
      });

      sessionPlayer.play();
    }
  }, []);

  const handleExitReplay = useCallback(() => {
    sessionPlayer.stop();
    sessionPlayer.unload();
    setIsReplayMode(false);
    setAircraft([]);
    setFlightPaths(new Map());
    setCollisionWarnings([]);
  }, []);

  // Show error screen if Mapbox token is invalid
  if (mapboxError) {
    return (
      <BackendErrorScreen
        errorType="mapbox"
        title="Invalid Mapbox Access Token"
        message="Unable to initialize the map. A valid Mapbox access token is required."
        error={mapboxError.message}
        details={[
          { label: "Token", value: MAPBOX_TOKEN.substring(0, 20) + "..." },
        ]}
        onRetry={handleRetryMapbox}
        showRetry={true}
        helpText="Please set a valid Mapbox access token in the VITE_MAPBOX_TOKEN environment variable. You can get a token from https://account.mapbox.com/access-tokens/"
      />
    );
  }

  // Show error screen if backend connection failed
  if (backendError) {
    return (
      <BackendErrorScreen
        errorType="backend"
        title="Backend Connection Failed"
        message="Unable to connect to the backend server."
        error={backendError.message}
        details={[{ label: "Backend URL", value: BACKEND_URL }]}
        onRetry={handleRetryConnection}
        showRetry={true}
      />
    );
  }

  // Show loading state while checking
  if (isCheckingMapbox) {
    return (
      <div
        className="app"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ textAlign: "center", color: "white" }}>
          <div
            style={{
              marginBottom: "16px",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <MapIcon size={32} />
          </div>
          <h2>Validating Mapbox token...</h2>
        </div>
      </div>
    );
  }

  // Show loading state while checking backend connection
  if (isCheckingConnection) {
    return (
      <div
        className="app"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ textAlign: "center", color: "white" }}>
          <div
            style={{
              marginBottom: "16px",
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Loader2 size={32} className="animate-spin" />
          </div>
          <h2>Connecting to backend...</h2>
        </div>
      </div>
    );
  }

  const filteredAircraft = aircraft.filter((ac) => selectedTypes.has(ac.type));

  const formatCoordinate = (value: number, isLatitude: boolean): string => {
    const absValue = Math.abs(value);
    const direction = isLatitude
      ? value >= 0
        ? "N"
        : "S"
      : value >= 0
      ? "E"
      : "W";
    return `${absValue.toFixed(
      DISPLAY_CONFIG.COORDINATE_DECIMAL_PLACES
    )}°${direction}`;
  };

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-content">
          <div className="app-header-title">
            <h1>Real-Time Aircraft Tracking</h1>
            <p className="subtitle">
              ADS-B Live Visualization with Flight Path Prediction
            </p>
          </div>

          <div className="app-header-info" style={{ display: "flex", gap: 16 }}>
            <span className="map-info">
              Center: {formatCoordinate(mapCenter.latitude, true)},{" "}
              {formatCoordinate(mapCenter.longitude, false)} | Radius:{" "}
              {(mapRadius * 0.621371).toFixed(
                DISPLAY_CONFIG.RADIUS_DECIMAL_PLACES
              )}{" "}
              {DISPLAY_CONFIG.RADIUS_UNIT}
            </span>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSearchSubmit();
                  }}
                  placeholder="Search callsign or ICAO24 (e.g. UAL123 or a1b2c3)"
                  style={{
                    width: 360,
                    maxWidth: "45vw",
                    padding: "8px 10px",
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.2)",
                    background: "rgba(0,0,0,0.25)",
                    color: "white",
                    outline: "none",
                  }}
                />
                <button
                  onClick={handleSearchSubmit}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.25)",
                    background: "rgba(255,255,255,0.08)",
                    color: "white",
                    cursor: "pointer",
                    fontWeight: 700,
                  }}
                  title="Search"
                >
                  Find
                </button>
              </div>
              {searchError && (
                <div style={{ fontSize: 12, color: "#FF6B6B" }}>
                  {searchError}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="app-main">
        <MapView
          aircraft={filteredAircraft}
          flightPaths={flightPaths}
          filter={{ types: selectedTypes }}
          showLabels={showLabels}
          showTrajectories={showTrajectories}
          showFlightPaths={showFlightPaths}
          mapboxToken={MAPBOX_TOKEN}
          onAircraftSelect={handleAircraftSelect}
          selectedAircraftId={selectedAircraft?.icao24 || null}
          highlightedAircraft={highlightedAircraft}
          centerOn={mapCenterTarget}
          onViewStateChange={handleMapViewStateChange}
          onMapClick={handleMapClick}
        />

        <CollisionWarningsPanel
          warnings={collisionWarnings}
          onSelectWarning={setSelectedWarning}
          selectedWarning={selectedWarning}
        />

        <div
          style={{
            position: "absolute",
            left: 16,
            bottom: 16,
            width: 420,
            maxWidth: "calc(100vw - 32px)",
            maxHeight: 260,
            overflow: "hidden",
            borderRadius: 12,
            background: "rgba(0,0,0,0.70)",
            color: "white",
            border: "1px solid rgba(255,255,255,0.12)",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              padding: "10px 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "1px solid rgba(255,255,255,0.12)",
            }}
          >
            <div style={{ fontWeight: 700 }}>Geofence Alerts</div>
            <button
              onClick={() => setGeofenceAlerts([])}
              style={{
                background: "transparent",
                color: "white",
                border: "1px solid rgba(255,255,255,0.25)",
                borderRadius: 8,
                padding: "6px 10px",
                cursor: "pointer",
                fontSize: 12,
              }}
              title="Clear alerts"
            >
              Clear
            </button>
          </div>

          <div style={{ padding: 12, overflowY: "auto" }}>
            {geofenceAlerts.length === 0 ? (
              <div style={{ opacity: 0.8 }}>No enter/exit events yet.</div>
            ) : (
              geofenceAlerts.slice(0, 50).map((a) => (
                <div
                  key={a.id}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "64px 1fr 86px 92px",
                    gap: 8,
                    padding: "6px 0",
                    borderBottom: "1px solid rgba(255,255,255,0.08)",
                    alignItems: "center",
                    fontSize: 12,
                  }}
                >
                  <span
                    style={{
                      fontWeight: 800,
                      color: a.type === "ENTER" ? "#7CFC00" : "#FF6B6B",
                    }}
                  >
                    {a.type}
                  </span>
                  <span
                    style={{ overflow: "hidden", textOverflow: "ellipsis" }}
                  >
                    {a.callsign ? `${a.callsign} (${a.icao24})` : a.icao24}
                  </span>
                  <span style={{ textAlign: "right", opacity: 0.9 }}>
                    {(a.distanceMeters / 1000).toFixed(2)} km
                  </span>
                  <span style={{ textAlign: "right", opacity: 0.8 }}>
                    {new Date(a.at).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bottom-right-controls">
          <button
            className="control-button settings-button"
            onClick={() => {
              setIsSettingsOpen(!isSettingsOpen);
              if (isSettingsOpen) setIsRecordingOpen(false);
            }}
            title="Settings"
          >
            <Settings size={20} />
          </button>
          <button
            className="control-button recording-button"
            onClick={() => {
              setIsRecordingOpen(!isRecordingOpen);
              if (isRecordingOpen) setIsSettingsOpen(false);
            }}
            title="Session Recording"
          >
            <Radio size={20} />
          </button>
        </div>

        {isSettingsOpen && (
          <CollisionSettingsPanel
            settings={collisionSettings}
            onSettingsChange={setCollisionSettings}
            selectedTypes={selectedTypes}
            onTypeToggle={handleTypeToggle}
            aircraftCount={filteredAircraft.length}
            showLabels={showLabels}
            onToggleLabels={() => setShowLabels(!showLabels)}
            showTrajectories={showTrajectories}
            onToggleTrajectories={() => setShowTrajectories(!showTrajectories)}
            showFlightPaths={showFlightPaths}
            onToggleFlightPaths={() => setShowFlightPaths(!showFlightPaths)}
            onClose={() => setIsSettingsOpen(false)}
          />
        )}

        {isRecordingOpen && (
          <RecordingPanel
            onLoadSession={handleLoadSession}
            isReplayMode={isReplayMode}
            onClose={() => setIsRecordingOpen(false)}
          />
        )}

        {isReplayMode && <PlaybackControls onExit={handleExitReplay} />}

        {selectedAircraft && (
          <div className="aircraft-info-panel">
            <button
              className="close-btn"
              onClick={() => setSelectedAircraft(null)}
            >
              <X size={20} />
            </button>
            <h2>Aircraft Details</h2>
            <div className="info-grid">
              <div className="info-item">
                <span className="label">Callsign:</span>
                <span className="value">
                  {selectedAircraft.callsign.trim() || selectedAircraft.icao24}
                </span>
              </div>
              <div className="info-item">
                <span className="label">ICAO24:</span>
                <span className="value">{selectedAircraft.icao24}</span>
              </div>
              <div className="info-item">
                <span className="label">Type:</span>
                <span className="value">{selectedAircraft.type}</span>
              </div>
              <div className="info-item">
                <span className="label">Altitude:</span>
                <span className="value">
                  {Math.round(selectedAircraft.position.altitude * 3.28084)} ft
                </span>
              </div>
              <div className="info-item">
                <span className="label">Speed:</span>
                <span className="value">
                  {Math.round(selectedAircraft.velocity * 1.94384)} kts
                </span>
              </div>
              <div className="info-item">
                <span className="label">Heading:</span>
                <span className="value">
                  {Math.round(selectedAircraft.heading)}°
                </span>
              </div>
              <div className="info-item">
                <span className="label">Vertical Rate:</span>
                <span className="value">
                  {Math.round(selectedAircraft.verticalRate * 196.85)} ft/min
                </span>
              </div>
              <div className="info-item">
                <span className="label">Status:</span>
                <span
                  className={`value ${
                    selectedAircraft.onGround ? "on-ground" : "airborne"
                  }`}
                >
                  {selectedAircraft.onGround ? "ON GROUND" : "AIRBORNE"}
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
