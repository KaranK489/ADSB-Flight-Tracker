import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Map as MapIcon, Loader2, Settings, Radio, X, Clock } from "lucide-react";
import "./App.css";
import MapView from "./components/MapView";
import CollisionWarningsPanel from "./components/CollisionWarningsPanel";
import CollisionSettingsPanel from "./components/CollisionSettingsPanel";
import { RecordingPanel } from "./components/RecordingPanel";
import { PlaybackControls } from "./components/PlaybackControls";
import { BackendErrorScreen } from "./components/BackendErrorScreen";
import { Aircraft, AircraftType } from "./types/aircraft";
import {
  CollisionWarning,
  CollisionSettings,
} from "./utils/collisionDetection";
import { detectCollisionsBackend, transformBackendAircraft } from "./utils/apiUtils";
import { sessionRecorder, RecordedSession } from "./utils/sessionRecorder";
import { sessionPlayer } from "./utils/sessionPlayer";
import { createAircraftWebSocketClient } from "./utils/aircraftWebSocket";
import {
  validateMapboxToken,
  calculateRadiusFromZoom,
  calculateMidpoint,
  haversineDistance,
  calculateZoomFromRadius,
  calculateBoundsFromCenterAndRadius,
} from "./utils/mapboxUtils";
import { getVerticalTrend, getVerticalTrendArrow } from "./utils/aircraftUtils";
import {
  MAPBOX_CONFIG,
  BACKEND_CONFIG,
  COLLISION_DEFAULTS,
  AIRCRAFT_TYPE_DEFAULTS,
  DISPLAY_CONFIG,
  MAP_CONFIG,
  FETCH_CONFIG,
} from "./config/constants";

const MAPBOX_TOKEN =
  import.meta.env.VITE_MAPBOX_TOKEN || MAPBOX_CONFIG.DEFAULT_TOKEN;
const BACKEND_URL =
  import.meta.env.VITE_BACKEND_URL || BACKEND_CONFIG.DEFAULT_URL;
const USE_WEBSOCKET = false;
const LIVE_POLL_SECONDS = (() => {
  const raw = import.meta.env.VITE_LIVE_SECONDS;
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(parsed)) return 120;
  return Math.max(15, Math.min(600, parsed));
})();

type GeofenceEventType = "ENTER" | "EXIT";

type GeofenceAlert = {
  id: string;
  type: GeofenceEventType;
  icao24: string;
  callsign?: string;
  at: number;
  distanceMeters: number;
};

type Bounds = {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
};
type GeofenceMode = "CIRCLE" | "BOUNDS";
type WsStatus = "connecting" | "connected" | "reconnecting" | "disconnected";

function App() {
  const [mapboxError, setMapboxError] = useState<{ message: string } | null>(
    null
  );
  const [isCheckingMapbox, setIsCheckingMapbox] = useState(true);
  const [backendError, setBackendError] = useState<{ message: string } | null>(
    null
  );
  const [isCheckingConnection, setIsCheckingConnection] = useState(false);

  const [wsStatus, setWsStatus] = useState<WsStatus>("connecting");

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
  const [rawAircraftCount, setRawAircraftCount] = useState(0);
  const [mapCenterTarget, setMapCenterTarget] = useState<{
    latitude: number;
    longitude: number;
    zoom?: number;
  } | null>(null);
  const mapStyleOptions = MAPBOX_CONFIG.STYLES;
  type MapStyleId = (typeof mapStyleOptions)[number]["id"];
  const [mapStyleId, setMapStyleId] = useState<MapStyleId>(
    MAPBOX_CONFIG.DEFAULT_STYLE_ID
  );
  const activeMapStyle = useMemo(
    () =>
      mapStyleOptions.find((style) => style.id === mapStyleId) ||
      mapStyleOptions[0],
    [mapStyleId, mapStyleOptions]
  );

  // ===== Geofence controls =====
  const [geofenceMode, setGeofenceMode] = useState<GeofenceMode>("CIRCLE");
  const [isGeofenceLocked, setIsGeofenceLocked] = useState(false);
  const [geofenceBounds, setGeofenceBounds] = useState<Bounds>(() => {
    const defaultRadiusKm = calculateRadiusFromZoom(
      MAP_CONFIG.DEFAULT_ZOOM,
      MAP_CONFIG.DEFAULT_CENTER.latitude
    );
    const b = calculateBoundsFromCenterAndRadius(
      MAP_CONFIG.DEFAULT_CENTER,
      defaultRadiusKm
    );
    return {
      minLat: b.minLat,
      maxLat: b.maxLat,
      minLon: b.minLon,
      maxLon: b.maxLon,
    };
  });

  const [geofenceAlerts, setGeofenceAlerts] = useState<GeofenceAlert[]>([]);
  const prevInsideRef = useRef<Map<string, boolean>>(new Map());
  const MAX_GEOFENCE_ALERTS = 200;

  const [searchQuery, setSearchQuery] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());

  // Refs to keep latest values accessible inside WebSocket callbacks
  const mapCenterRef = useRef(mapCenter);
  const mapRadiusRef = useRef(mapRadius);
  const collisionSettingsRef = useRef(collisionSettings);
  const collisionWarningsRef = useRef<CollisionWarning[]>([]);
  const geofenceModeRef = useRef(geofenceMode);
  const geofenceBoundsRef = useRef(geofenceBounds);
  const wsClientRef = useRef<ReturnType<
    typeof createAircraftWebSocketClient
  > | null>(null);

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

  // Keep refs in sync with state for use in WebSocket callbacks
  useEffect(() => {
    mapCenterRef.current = mapCenter;
  }, [mapCenter]);

  useEffect(() => {
    mapRadiusRef.current = mapRadius;
  }, [mapRadius]);

  useEffect(() => {
    collisionSettingsRef.current = collisionSettings;
  }, [collisionSettings]);

  useEffect(() => {
    collisionWarningsRef.current = collisionWarnings;
  }, [collisionWarnings]);

  useEffect(() => {
    geofenceModeRef.current = geofenceMode;
  }, [geofenceMode]);

  useEffect(() => {
    geofenceBoundsRef.current = geofenceBounds;
  }, [geofenceBounds]);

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

  const normalizeBounds = (b: Bounds): Bounds => ({
    minLat: Math.min(b.minLat, b.maxLat),
    maxLat: Math.max(b.minLat, b.maxLat),
    minLon: Math.min(b.minLon, b.maxLon),
    maxLon: Math.max(b.minLon, b.maxLon),
  });

  const isInsideGeofence = (acLat: number, acLon: number) => {
    if (geofenceModeRef.current === "CIRCLE") {
      const centerLat = mapCenterRef.current.latitude;
      const centerLon = mapCenterRef.current.longitude;
      const radiusMeters = mapRadiusRef.current * 1000;
      const distanceMeters = haversineMeters(
        centerLat,
        centerLon,
        acLat,
        acLon
      );
      return { isInside: distanceMeters <= radiusMeters, distanceMeters };
    }

    const b = normalizeBounds(geofenceBoundsRef.current);
    const isInside =
      acLat >= b.minLat &&
      acLat <= b.maxLat &&
      acLon >= b.minLon &&
      acLon <= b.maxLon;

    const centerLat = mapCenterRef.current.latitude;
    const centerLon = mapCenterRef.current.longitude;
    const distanceMeters = haversineMeters(centerLat, centerLon, acLat, acLon);

    return { isInside, distanceMeters };
  };

  const applyBoundsToBackend = (bounds: Bounds) => {
    const normalized = normalizeBounds(bounds);
    setGeofenceBounds(normalized);
    if (USE_WEBSOCKET) {
      wsClientRef.current?.setBounds(normalized);
    }
  };

  const getAdaptiveMaxPoints = (radiusKm: number, aircraftCount: number) => {
    // Smaller radius => higher detail. Bigger radius => lower detail.
    let maxPoints: number;

    if (radiusKm <= 25) maxPoints = 120;
    else if (radiusKm <= 75) maxPoints = 90;
    else if (radiusKm <= 150) maxPoints = 65;
    else if (radiusKm <= 300) maxPoints = 45;
    else maxPoints = 30;

    if (aircraftCount >= 300)
      maxPoints = Math.max(18, Math.floor(maxPoints * 0.4));
    else if (aircraftCount >= 200)
      maxPoints = Math.max(22, Math.floor(maxPoints * 0.55));
    else if (aircraftCount >= 120)
      maxPoints = Math.max(26, Math.floor(maxPoints * 0.7));

    const envCap = import.meta.env.VITE_MAX_FLIGHT_PATH_POINTS
      ? parseInt(import.meta.env.VITE_MAX_FLIGHT_PATH_POINTS, 10)
      : null;

    if (envCap && Number.isFinite(envCap))
      maxPoints = Math.min(maxPoints, envCap);

    return maxPoints;
  };

  const getMinMoveMeters = (radiusKm: number, aircraftCount: number) => {
    let minMove: number;

    if (radiusKm <= 25) minMove = 75;
    else if (radiusKm <= 75) minMove = 150;
    else if (radiusKm <= 150) minMove = 250;
    else if (radiusKm <= 300) minMove = 400;
    else minMove = 650;

    if (aircraftCount >= 300) minMove *= 1.6;
    else if (aircraftCount >= 200) minMove *= 1.35;
    else if (aircraftCount >= 120) minMove *= 1.15;

    return minMove;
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

        const response = await fetch(`${BACKEND_URL}/health`, {
          signal: controller.signal,
          method: "GET",
        });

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
            ? `Connection timeout - backend did not respond within ${BACKEND_CONFIG.CONNECTION_TIMEOUT / 1000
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

      const response = await fetch(`${BACKEND_URL}/health`, {
        signal: controller.signal,
        method: "GET",
      });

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
          ? `Connection timeout - backend did not respond within ${BACKEND_CONFIG.CONNECTION_TIMEOUT / 1000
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

  // Live data stream (REST polling by default)
  useEffect(() => {
    if (backendError || isCheckingConnection || isReplayMode) return;

    const handleLiveSnapshot = (liveAircraft: Aircraft[]) => {
      setAircraft(liveAircraft);
      setLastUpdate(new Date());

      // Update flight paths (adaptive + decimation)
      updateFlightPaths(liveAircraft);

      // Detect collisions (only usable aircraft)
      const usableAircraft = liveAircraft.filter(
        (ac) =>
          Number.isFinite(ac.position.latitude) &&
          Number.isFinite(ac.position.longitude) &&
          Number.isFinite(ac.position.altitude)
      );

      // Call backend for collision detection
      const currentCollisionSettings = collisionSettingsRef.current;
      detectCollisionsBackend(usableAircraft, currentCollisionSettings)
        .then((warnings) => {
          setCollisionWarnings(warnings);
          collisionWarningsRef.current = warnings;
        })
        .catch((error) => {
          console.error("Collision detection error:", error);
          setCollisionWarnings([]);
          collisionWarningsRef.current = [];
        });

      setGeofenceAlerts((prevAlerts) => {
        const nextAlerts = [...prevAlerts];
        const prevInside = prevInsideRef.current;

        for (const ac of usableAircraft) {
          const acLat = ac.position.latitude;
          const acLon = ac.position.longitude;

          const { isInside, distanceMeters } = isInsideGeofence(acLat, acLon);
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
        sessionRecorder.recordSnapshot(liveAircraft, collisionWarningsRef.current);
      }
    };

    if (USE_WEBSOCKET) {
      const client = createAircraftWebSocketClient(BACKEND_URL);
      wsClientRef.current = client;

      const unsubStatus = client.onStatus((status) => setWsStatus(status));
      client.connect();

      // On first connect, push initial bounds depending on mode
      const initialBounds =
        geofenceModeRef.current === "BOUNDS"
          ? geofenceBoundsRef.current
          : (() => {
            const b = calculateBoundsFromCenterAndRadius(
              mapCenterRef.current,
              mapRadiusRef.current
            );
            return {
              minLat: b.minLat,
              maxLat: b.maxLat,
              minLon: b.minLon,
              maxLon: b.maxLon,
            };
          })();
      client.setBounds(normalizeBounds(initialBounds));

      const unsubscribe = client.onSnapshot((liveAircraft) => {
        handleLiveSnapshot(liveAircraft);
      });

      return () => {
        unsubscribe();
        unsubStatus();
        client.disconnect();
        wsClientRef.current = null;
      };
    }

    wsClientRef.current = null;
    setWsStatus("connecting");

    let cancelled = false;
    let pollTimer: number | null = null;
    let hadSuccess = false;

    const pollLiveAircraft = async () => {
      if (cancelled) return;
      try {
        const response = await fetch(
          `${BACKEND_URL}/api/aircraft/live?seconds=${LIVE_POLL_SECONDS}`,
          { cache: "no-store" }
        );

        if (!response.ok) {
          throw new Error(
            `Live fetch failed: ${response.status} ${response.statusText}`
          );
        }

        const data = await response.json();
        if (!Array.isArray(data)) {
          throw new Error("Live response was not an array");
        }

        setRawAircraftCount(data.length);

        const liveAircraft: Aircraft[] = [];
        for (const backendAc of data) {
          const transformed = transformBackendAircraft(backendAc);
          if (transformed) liveAircraft.push(transformed);
        }

        console.info(`[Live] Received ${liveAircraft.length} aircraft`);
        setWsStatus("connected");
        hadSuccess = true;
        handleLiveSnapshot(liveAircraft);
      } catch (error) {
        console.error("[Live] Failed to fetch aircraft:", error);
        setWsStatus(hadSuccess ? "reconnecting" : "disconnected");
      } finally {
        if (!cancelled) {
          pollTimer = window.setTimeout(
            pollLiveAircraft,
            FETCH_CONFIG.AIRCRAFT_UPDATE_INTERVAL
          );
        }
      }
    };

    pollLiveAircraft();

    return () => {
      cancelled = true;
      if (pollTimer) window.clearTimeout(pollTimer);
      setWsStatus("disconnected");
    };
  }, [backendError, isCheckingConnection, isReplayMode, USE_WEBSOCKET]);

  const updateFlightPaths = (aircraftData: Aircraft[]) => {
    const radiusKm = mapRadiusRef.current;
    const aircraftCount = aircraftData.length;

    const maxPoints = getAdaptiveMaxPoints(radiusKm, aircraftCount);
    const minMoveMeters = getMinMoveMeters(radiusKm, aircraftCount);

    setFlightPaths((prev) => {
      const updated = new Map(prev);

      for (const ac of aircraftData) {
        const lat = ac.position.latitude;
        const lon = ac.position.longitude;
        const alt = ac.position.altitude;

        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          !Number.isFinite(alt)
        ) {
          continue;
        }

        const existingPath = updated.get(ac.icao24) || [];
        const last =
          existingPath.length > 0
            ? existingPath[existingPath.length - 1]
            : null;

        if (last) {
          const lastLon = last[0];
          const lastLat = last[1];

          if (Number.isFinite(lastLat) && Number.isFinite(lastLon)) {
            const moved = haversineMeters(lastLat, lastLon, lat, lon);
            if (moved < minMoveMeters) {
              if (existingPath.length > maxPoints) {
                updated.set(ac.icao24, existingPath.slice(-maxPoints));
              }
              continue;
            }
          }
        }

        const newPoint: number[] = [lon, lat, alt];
        const nextPath = [...existingPath, newPoint].slice(-maxPoints);
        updated.set(ac.icao24, nextPath);
      }

      // Optional: cleanup paths for aircraft no longer present (keeps memory stable)
      const seen = new Set(aircraftData.map((ac) => ac.icao24));
      for (const key of updated.keys()) {
        if (!seen.has(key) && updated.get(key)?.length) {
          // keep it for a bit if you want trails to remain; otherwise delete
          // updated.delete(key);
        }
      }

      return updated;
    });
  };

  const handleTypeToggle = useCallback((type: AircraftType) => {
    setSelectedTypes((prev) => {
      const updated = new Set(prev);
      if (updated.has(type)) updated.delete(type);
      else updated.add(type);
      return updated;
    });
  }, []);

  const handleAircraftSelect = useCallback((aircraft: Aircraft | null) => {
    setSelectedAircraft(aircraft);
  }, []);

  const handleMapClick = useCallback(() => {
    setSelectedWarning(null);
  }, []);

  const handleMapViewStateChange = useCallback(
    (center: { latitude: number; longitude: number }, radius: number) => {
      setMapCenter(center);
      setMapRadius(radius);

      const wsClient = wsClientRef.current;
      const canSendBounds = USE_WEBSOCKET && wsClient;

      if (geofenceModeRef.current === "CIRCLE") {
        const bounds = calculateBoundsFromCenterAndRadius(center, radius);
        if (canSendBounds) {
          wsClient.setBounds({
            minLat: bounds.minLat,
            maxLat: bounds.maxLat,
            minLon: bounds.minLon,
            maxLon: bounds.maxLon,
          });
        }
        return;
      }

      if (!isGeofenceLocked) {
        const bounds = calculateBoundsFromCenterAndRadius(center, radius);
        applyBoundsToBackend({
          minLat: bounds.minLat,
          maxLat: bounds.maxLat,
          minLon: bounds.minLon,
          maxLon: bounds.maxLon,
        });
      } else if (canSendBounds) {
        wsClient.setBounds(normalizeBounds(geofenceBoundsRef.current));
      }
    },
    [isGeofenceLocked, USE_WEBSOCKET]
  );

  // Handle warning selection: highlight aircraft and center map
  useEffect(() => {
    if (selectedWarning) {
      const aircraftIds = new Set([
        selectedWarning.aircraft1.icao24,
        selectedWarning.aircraft2.icao24,
      ]);
      setHighlightedAircraft(aircraftIds);

      const midpoint = calculateMidpoint(
        selectedWarning.aircraft1.position,
        selectedWarning.aircraft2.position
      );

      const currentDistanceMeters = haversineDistance(
        selectedWarning.aircraft1.position,
        selectedWarning.aircraft2.position
      );

      const targetRadiusMeters = currentDistanceMeters * 2.5;
      const targetRadiusKm = targetRadiusMeters / 1000;

      const zoom = calculateZoomFromRadius(targetRadiusKm, midpoint.latitude);
      const clampedZoom = Math.max(8, Math.min(15, zoom));

      setMapCenterTarget({
        latitude: midpoint.latitude,
        longitude: midpoint.longitude,
        zoom: clampedZoom,
      });
    } else {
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
              marginBottom: 16,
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
              marginBottom: 16,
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
  const selectedAircraftTrend = selectedAircraft
    ? getVerticalTrend(selectedAircraft)
    : null;
  const selectedAircraftTrendArrow = selectedAircraftTrend
    ? getVerticalTrendArrow(selectedAircraftTrend)
    : "";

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

  const formatBounds = (b: Bounds) => {
    const n = normalizeBounds(b);
    return `${n.minLat.toFixed(2)}..${n.maxLat.toFixed(2)}, ${n.minLon.toFixed(
      2
    )}..${n.maxLon.toFixed(2)}`;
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

            <span className="map-info" style={{ opacity: 0.85 }}>
              API: <strong>{rawAircraftCount}</strong> / Visible:{" "}
              <strong>{filteredAircraft.length}</strong>
            </span>


            {/* New info panel */}
            <span className="map-info" style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <span>Aircraft: <strong>{filteredAircraft.length}</strong></span>
              <span style={{ 
                color: collisionWarnings.length > 0 ? "#FF6B6B" : "inherit",
                fontWeight: collisionWarnings.length > 0 ? 700 : 400
              }}>
                Warnings: <strong>{collisionWarnings.length}</strong>
              </span>
              <span style={{ 
                color: geofenceAlerts.length > 0 ? "#FFD93D" : "inherit"
              }}>
                Alerts: <strong>{geofenceAlerts.length}</strong>
              </span>
              <span style={{ display: "flex", gap: 4, alignItems: "center", opacity: 0.85 }}>
                <Clock size={14} />
                {lastUpdate.toLocaleTimeString()}
              </span>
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
        {wsStatus !== "connected" && !isReplayMode && (
          <div
            style={{
              position: "absolute",
              top: 72,
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 2000,
              padding: "8px 12px",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.18)",
              background: "rgba(0,0,0,0.55)",
              color: "white",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {wsStatus === "connecting" && "Connecting to live feed..."}
            {wsStatus === "reconnecting" &&
              "Live feed dropped — reconnecting (showing last snapshot)."}
            {wsStatus === "disconnected" &&
              "Live feed disconnected (showing last snapshot)."}
          </div>
        )}

        <MapView
          aircraft={filteredAircraft}
          flightPaths={flightPaths}
          filter={{ types: selectedTypes }}
          showLabels={showLabels}
          showTrajectories={showTrajectories}
          showFlightPaths={showFlightPaths}
          mapboxToken={MAPBOX_TOKEN}
          mapStyle={activeMapStyle.url}
          onAircraftSelect={handleAircraftSelect}
          selectedAircraftId={selectedAircraft?.icao24 || null}
          highlightedAircraft={highlightedAircraft}
          centerOn={mapCenterTarget}
          onViewStateChange={handleMapViewStateChange}
          onMapClick={handleMapClick}
        />

        <div className="map-style-dock" aria-label="Map style switcher">
          <div className="map-style-card">
            <div className="switcher-label">Map Style</div>
            <div className="style-pill-row">
              {mapStyleOptions.map((style) => (
                <button
                  key={style.id}
                  className={`style-pill ${style.id === mapStyleId ? "active" : ""}`}
                  onClick={() => setMapStyleId(style.id)}
                  title={style.description}
                >
                  {style.label}
                </button>
              ))}
            </div>
          </div>
        </div>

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
            width: 520,
            maxWidth: "calc(100vw - 32px)",
            maxHeight: 280,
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
              gap: 10,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontWeight: 800 }}>Geofence Alerts</div>
              {geofenceMode === "BOUNDS" ? (
                <div style={{ fontSize: 12, opacity: 0.85 }}>
                  Bounds: {formatBounds(geofenceBounds)}{" "}
                  <span style={{ opacity: 0.8 }}>
                    ({isGeofenceLocked ? "locked" : "unlocked"})
                  </span>
                </div>
              ) : (
                <div style={{ fontSize: 12, opacity: 0.85 }}>
                  Mode: circle (center + radius)
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <select
                value={geofenceMode}
                onChange={(e) => {
                  const mode = e.target.value as GeofenceMode;
                  setGeofenceMode(mode);

                  if (mode === "BOUNDS") {
                    const b = calculateBoundsFromCenterAndRadius(
                      mapCenterRef.current,
                      mapRadiusRef.current
                    );
                    applyBoundsToBackend({
                      minLat: b.minLat,
                      maxLat: b.maxLat,
                      minLon: b.minLon,
                      maxLon: b.maxLon,
                    });
                  } else {
                    const b = calculateBoundsFromCenterAndRadius(
                      mapCenterRef.current,
                      mapRadiusRef.current
                    );
                    if (USE_WEBSOCKET) {
                      wsClientRef.current?.setBounds({
                        minLat: b.minLat,
                        maxLat: b.maxLat,
                        minLon: b.minLon,
                        maxLon: b.maxLon,
                      });
                    }
                  }
                }}
                style={{
                  padding: "6px 10px",
                  borderRadius: 8,
                  border: "1px solid rgba(255,255,255,0.25)",
                  background: "rgba(0,0,0,0.25)",
                  color: "white",
                  outline: "none",
                }}
                title="Geofence mode"
              >
                <option value="CIRCLE">Circle</option>
                <option value="BOUNDS">Bounds</option>
              </select>

              {geofenceMode === "BOUNDS" && (
                <>
                  <button
                    onClick={() => setIsGeofenceLocked((v) => !v)}
                    style={{
                      background: "transparent",
                      color: "white",
                      border: "1px solid rgba(255,255,255,0.25)",
                      borderRadius: 8,
                      padding: "6px 10px",
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                    title="Lock/unlock bounds so panning/zooming won't change the geofence"
                  >
                    {isGeofenceLocked ? "Locked" : "Unlocked"}
                  </button>

                  <button
                    onClick={() => {
                      const b = calculateBoundsFromCenterAndRadius(
                        mapCenterRef.current,
                        mapRadiusRef.current
                      );
                      applyBoundsToBackend({
                        minLat: b.minLat,
                        maxLat: b.maxLat,
                        minLon: b.minLon,
                        maxLon: b.maxLon,
                      });
                    }}
                    style={{
                      background: "transparent",
                      color: "white",
                      border: "1px solid rgba(255,255,255,0.25)",
                      borderRadius: 8,
                      padding: "6px 10px",
                      cursor: "pointer",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                    title="Set bounds from current view and push to backend"
                  >
                    Use view
                  </button>
                </>
              )}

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
                <span className="label">Vertical Trend:</span>
                <span className="value">
                  {selectedAircraftTrend
                    ? `${selectedAircraftTrendArrow} ${selectedAircraftTrend}`
                    : "UNKNOWN"}
                </span>
              </div>
              <div className="info-item">
                <span className="label">Status:</span>
                <span
                  className={`value ${selectedAircraft.onGround ? "on-ground" : "airborne"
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
