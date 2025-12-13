import React from "react";
import {
  Plane,
  PlaneTakeoff,
  PlaneLanding,
  Shield,
  Triangle,
  X,
} from "lucide-react";
import { CollisionSettings } from "../utils/collisionDetection";
import { AircraftType } from "../types/aircraft";
import "../styles/CollisionSettings.css";

interface CollisionSettingsPanelProps {
  settings: CollisionSettings;
  onSettingsChange: (settings: CollisionSettings) => void;
  selectedTypes: Set<AircraftType>;
  onTypeToggle: (type: AircraftType) => void;
  aircraftCount: number;
  showLabels?: boolean;
  onToggleLabels?: () => void;
  showTrajectories?: boolean;
  onToggleTrajectories?: () => void;
  showFlightPaths?: boolean;
  onToggleFlightPaths?: () => void;
  onClose?: () => void;
}

const getAircraftIcon = (type: AircraftType) => {
  switch (type) {
    case AircraftType.LARGE_JET:
      return <Plane size={18} />;
    case AircraftType.SMALL_JET:
      return <PlaneTakeoff size={18} />;
    case AircraftType.LIGHT_AIRCRAFT:
      return <PlaneLanding size={18} />;
    case AircraftType.ROTARY_WING:
      return <Plane size={18} style={{ transform: "rotate(45deg)" }} />;
    case AircraftType.MILITARY:
      return <Shield size={18} />;
    case AircraftType.UNKNOWN:
      return <Triangle size={18} />;
    default:
      return <Triangle size={18} />;
  }
};

const AIRCRAFT_TYPE_INFO: Record<
  AircraftType,
  { label: string; color: string }
> = {
  [AircraftType.LARGE_JET]: {
    label: "Large Jets",
    color: "#0078ff",
  },
  [AircraftType.SMALL_JET]: {
    label: "Small Jets",
    color: "#00c896",
  },
  [AircraftType.LIGHT_AIRCRAFT]: {
    label: "Light Aircraft",
    color: "#64c864",
  },
  [AircraftType.ROTARY_WING]: {
    label: "Rotary Wing",
    color: "#ff9600",
  },
  [AircraftType.MILITARY]: { label: "Military", color: "#ff3232" },
  [AircraftType.UNKNOWN]: { label: "Unknown", color: "#969696" },
};

export const CollisionSettingsPanel: React.FC<CollisionSettingsPanelProps> = ({
  settings,
  onSettingsChange,
  selectedTypes,
  onTypeToggle,
  aircraftCount,
  showLabels,
  onToggleLabels,
  showTrajectories,
  onToggleTrajectories,
  showFlightPaths,
  onToggleFlightPaths,
  onClose,
}) => {
  const handleChange = (key: keyof CollisionSettings, value: number) => {
    onSettingsChange({
      ...settings,
      [key]: value,
    });
  };

  return (
    <div className="collision-settings-panel">
      <div className="settings-header">
        <h2>Collision Settings</h2>
        {onClose && (
          <button className="close-button" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="settings-content">
        <div className="setting-group">
          <label className="setting-label">
            <span className="label-text">Max Horizontal Sep (NM):</span>
            <span className="label-value">
              {settings.maxHorizontalSeparation}
            </span>
          </label>
          <input
            type="range"
            min="1"
            max="10"
            step="0.5"
            value={settings.maxHorizontalSeparation}
            onChange={(e) =>
              handleChange(
                "maxHorizontalSeparation",
                parseFloat(e.target.value)
              )
            }
            className="setting-slider"
          />
          <div className="slider-markers">
            <span>1</span>
            <span>5</span>
            <span>10</span>
          </div>
        </div>

        <div className="setting-group">
          <label className="setting-label">
            <span className="label-text">Max Vertical Sep (ft):</span>
            <span className="label-value">
              {settings.maxVerticalSeparation}
            </span>
          </label>
          <input
            type="range"
            min="500"
            max="2000"
            step="100"
            value={settings.maxVerticalSeparation}
            onChange={(e) =>
              handleChange("maxVerticalSeparation", parseFloat(e.target.value))
            }
            className="setting-slider"
          />
          <div className="slider-markers">
            <span>500</span>
            <span>1000</span>
            <span>2000</span>
          </div>
        </div>

        <div className="setting-group">
          <label className="setting-label">
            <span className="label-text">Cone Half-Angle (°):</span>
            <span className="label-value">{settings.coneHalfAngle}</span>
          </label>
          <input
            type="range"
            min="5"
            max="45"
            step="5"
            value={settings.coneHalfAngle}
            onChange={(e) =>
              handleChange("coneHalfAngle", parseFloat(e.target.value))
            }
            className="setting-slider"
          />
          <div className="slider-markers">
            <span>5</span>
            <span>25</span>
            <span>45</span>
          </div>
        </div>

        <div className="setting-group">
          <label className="setting-label">
            <span className="label-text">Prediction Horizon (s):</span>
            <span className="label-value">{settings.predictionHorizon}</span>
          </label>
          <input
            type="range"
            min="30"
            max="300"
            step="30"
            value={settings.predictionHorizon}
            onChange={(e) =>
              handleChange("predictionHorizon", parseFloat(e.target.value))
            }
            className="setting-slider"
          />
          <div className="slider-markers">
            <span>30</span>
            <span>165</span>
            <span>300</span>
          </div>
        </div>

        <div className="setting-group">
          <label className="setting-label">
            <span className="label-text">Distance Sensitivity (σm²):</span>
            <span className="label-value">{settings.distanceSensitivity}</span>
          </label>
          <input
            type="range"
            min="100"
            max="1000"
            step="50"
            value={settings.distanceSensitivity}
            onChange={(e) =>
              handleChange("distanceSensitivity", parseFloat(e.target.value))
            }
            className="setting-slider"
          />
          <div className="slider-markers">
            <span>100</span>
            <span>550</span>
            <span>1000</span>
          </div>
        </div>

        <div className="setting-group">
          <label className="setting-label">
            <span className="label-text">Time Sensitivity (σT):</span>
            <span className="label-value">{settings.timeSensitivity}</span>
          </label>
          <input
            type="range"
            min="30"
            max="300"
            step="10"
            value={settings.timeSensitivity}
            onChange={(e) =>
              handleChange("timeSensitivity", parseFloat(e.target.value))
            }
            className="setting-slider"
          />
          <div className="slider-markers">
            <span>30</span>
            <span>165</span>
            <span>300</span>
          </div>
        </div>

        <div className="settings-divider"></div>

        {/* Aircraft Count Section */}
        <div className="aircraft-count-section">
          <h3>Aircraft Count: {aircraftCount}</h3>
        </div>

        <div className="settings-divider"></div>

        {/* Display Options Section */}
        {(onToggleLabels || onToggleTrajectories || onToggleFlightPaths) && (
          <>
            <div className="settings-divider"></div>
            <div className="display-options-section">
              <h3>Display Options</h3>
              <div className="display-toggles">
                {onToggleLabels && (
                  <label className="toggle-label">
                    <input
                      type="checkbox"
                      checked={showLabels}
                      onChange={onToggleLabels}
                    />
                    <span>Show Labels</span>
                  </label>
                )}
                {onToggleTrajectories && (
                  <label className="toggle-label">
                    <input
                      type="checkbox"
                      checked={showTrajectories}
                      onChange={onToggleTrajectories}
                    />
                    <span>Show Trajectories</span>
                  </label>
                )}
                {onToggleFlightPaths && (
                  <label className="toggle-label">
                    <input
                      type="checkbox"
                      checked={showFlightPaths}
                      onChange={onToggleFlightPaths}
                    />
                    <span>Show Flight Paths</span>
                  </label>
                )}
              </div>
            </div>
          </>
        )}

        <div className="settings-divider"></div>

        {/* Aircraft Types Filter Section */}
        <div className="aircraft-types-section">
          <h3>Aircraft Types</h3>
          <div className="aircraft-type-buttons">
            {Object.entries(AIRCRAFT_TYPE_INFO).map(([type, info]) => {
              const isSelected = selectedTypes.has(type as AircraftType);
              return (
                <button
                  key={type}
                  className={`aircraft-type-btn ${isSelected ? "active" : ""}`}
                  onClick={() => onTypeToggle(type as AircraftType)}
                  style={{
                    borderColor: isSelected
                      ? info.color
                      : "rgba(255, 255, 255, 0.2)",
                    backgroundColor: isSelected
                      ? `${info.color}22`
                      : "rgba(255, 255, 255, 0.05)",
                  }}
                >
                  <span className="type-icon">
                    {getAircraftIcon(type as AircraftType)}
                  </span>
                  <span className="type-label">{info.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CollisionSettingsPanel;
