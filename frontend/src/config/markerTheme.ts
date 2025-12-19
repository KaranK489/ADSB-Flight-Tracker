import { AircraftType } from "../types/aircraft";

// Theme configuration for flight markers
export interface MarkerTheme {
  // Aircraft marker colors
  aircraft: {
    fill: {
      [key in AircraftType]: [number, number, number]; // RGB values
    };
    stroke: {
      default: [number, number, number];
      selected: [number, number, number];
      highlighted: [number, number, number];
    };
    opacity: {
      default: number;
      selected: number;
    };
  };

  // Label styling
  label: {
    color: {
      default: [number, number, number, number]; // RGBA
      selected: [number, number, number, number];
      highlighted: [number, number, number, number];
    };
    outline: {
      color: [number, number, number, number];
      width: number;
    };
    font: {
      family: string;
      weight: string;
      sizes: {
        default: number;
        selected: number;
        highlighted: number;
      };
    };
  };

  // Trajectory/path colors
  trajectory: {
    cone: [number, number, number, number]; // RGBA
    path: [number, number, number, number];
    pathSelected: [number, number, number, number]; // RGBA for selected aircraft path
  };

  verticalTrend: {
    climbing: [number, number, number];
    descending: [number, number, number];
    level: [number, number, number];
  };

  // Tooltip styling
  tooltip: {
    background: string;
    text: string;
    border: string;
    status: {
      airborne: string;
      onGround: string;
    };
  };
}

// Light theme (dark UI elements for light backgrounds)
export const lightTheme: MarkerTheme = {
  aircraft: {
    fill: {
      [AircraftType.LARGE_JET]: [0, 100, 200], // Blue
      [AircraftType.SMALL_JET]: [0, 150, 120], // Teal
      [AircraftType.LIGHT_AIRCRAFT]: [50, 150, 50], // Green
      [AircraftType.ROTARY_WING]: [200, 120, 0], // Orange
      [AircraftType.MILITARY]: [200, 0, 0], // Red
      [AircraftType.UNKNOWN]: [100, 100, 100], // Gray
    },
    stroke: {
      default: [0, 0, 0], // Black outline
      selected: [255, 200, 0], // Yellow for selected
      highlighted: [255, 0, 0], // Red for warnings
    },
    opacity: {
      default: 0.8,
      selected: 1.0,
    },
  },
  label: {
    color: {
      default: [0, 0, 0, 255], // Black text
      selected: [200, 150, 0, 255], // Dark yellow text
      highlighted: [255, 0, 0, 255], // Red text
    },
    outline: {
      color: [255, 255, 255, 255], // White outline
      width: 2,
    },
    font: {
      family: "Monaco, monospace",
      weight: "bold",
      sizes: {
        default: 11,
        selected: 14,
        highlighted: 16,
      },
    },
  },
  trajectory: {
    cone: [255, 255, 0, 255], // Bright yellow trajectory cones
    path: [100, 100, 100, 100], // Gray flight paths
    pathSelected: [0, 255, 0, 255], // Green for selected aircraft path
  },
  verticalTrend: {
    climbing: [60, 179, 113], // Green
    descending: [243, 156, 18], // Orange
    level: [120, 120, 120], // Gray
  },
  tooltip: {
    background: "rgba(255, 255, 255, 0.95)",
    text: "#000000",
    border: "rgba(0, 0, 0, 0.2)",
    status: {
      airborne: "#28a745",
      onGround: "#dc3545",
    },
  },
};

// Export default theme
export const defaultTheme = lightTheme;
