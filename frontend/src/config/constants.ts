/**
 * Frontend application constants
 */

// Map Configuration
export const MAP_CONFIG = {
  // Chicago, IL coordinates (default center)
  DEFAULT_CENTER: {
    latitude: 41.8781,
    longitude: -87.6298,
  },
  // Default zoom level (approximately 50-100km radius depending on latitude)
  DEFAULT_ZOOM: 8,
  // Default map view state
  DEFAULT_PITCH: 45,
  DEFAULT_BEARING: 0,
} as const;

// Backend API Configuration
export const BACKEND_CONFIG = {
  DEFAULT_URL: "http://127.0.0.1:8000",
  // Default bounds for Chicago area (matches backend defaults)
  DEFAULT_BOUNDS: {
    minLat: 41.0,
    maxLat: 43.0,
    minLon: -88.5,
    maxLon: -86.5,
  },
  // Connection timeout in milliseconds
  CONNECTION_TIMEOUT: 5000,
} as const;

// Mapbox Configuration
export const MAPBOX_CONFIG = {
  DEFAULT_TOKEN: "pk.eyJ1IjoiZXhhbXBsZSIsImEiOiJjbGV4YW1wbGUifQ.example",
  // Default map style (vector with terrain + POIs)
  MAP_STYLE: "mapbox://styles/mapbox/standard",
  DEFAULT_STYLE_ID: "standard",
  STYLES: [
    {
      id: "standard",
      label: "Standard",
      url: "mapbox://styles/mapbox/standard",
      description: "Default 3D vector basemap with terrain",
    },
    {
      id: "satellite",
      label: "Satellite",
      url: "mapbox://styles/mapbox/satellite-streets-v12",
      description: "Imagery with street overlays",
    },
    {
      id: "streets",
      label: "Streets",
      url: "mapbox://styles/mapbox/streets-v12",
      description: "Clean street-focused vector style",
    },
    {
      id: "outdoors",
      label: "Outdoors",
      url: "mapbox://styles/mapbox/outdoors-v12",
      description: "Terrain-forward style with trails",
    },
    {
      id: "light",
      label: "Light",
      url: "mapbox://styles/mapbox/light-v11",
      description: "Bright minimal basemap",
    },
    {
      id: "dark",
      label: "Dark",
      url: "mapbox://styles/mapbox/dark-v11",
      description: "Low-glare night mode",
    },
  ] as const,
  TERRAIN_EXAGGERATION: 1.5,
  FOG_RANGE: [0.8, 8] as [number, number],
  FOG_COLOR: "#ccc",
  FOG_HORIZON_BLEND: 0.1,
} as const;

// Collision Detection Default Settings
export const COLLISION_DEFAULTS = {
  maxHorizontalSeparation: 2000, // nautical miles
  maxVerticalSeparation: 1000, // feet
  predictionHorizon: 60, // seconds
  coneHalfAngle: 15, // degrees
  distanceSensitivity: 500, // meters
  timeSensitivity: 120, // seconds
} as const;

// Aircraft Type Defaults
export const AIRCRAFT_TYPE_DEFAULTS = [
  "LARGE_JET",
  "SMALL_JET",
  "LIGHT_AIRCRAFT",
  "ROTARY_WING",
  "MILITARY",
  "UNKNOWN",
] as const;

// Display Configuration
export const DISPLAY_CONFIG = {
  COORDINATE_DECIMAL_PLACES: 4,
  RADIUS_DECIMAL_PLACES: 1,
  RADIUS_UNIT: "mi" as const,
} as const;

// Data Fetching Configuration
export const FETCH_CONFIG = {
  AIRCRAFT_UPDATE_INTERVAL: 5000, // milliseconds
  MAX_FLIGHT_PATH_POINTS: 50,
} as const;
