import React from "react";
import {
  Plane,
  PlaneTakeoff,
  Shield,
  Triangle,
  Helicopter,
} from "lucide-react";
import { AircraftType } from "../types/aircraft";
import "../styles/AircraftControls.css";

interface AircraftControlsProps {
  selectedTypes: Set<AircraftType>;
  onTypeToggle: (type: AircraftType) => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  showTrajectories: boolean;
  onToggleTrajectories: () => void;
  showFlightPaths: boolean;
  onToggleFlightPaths: () => void;
  aircraftCount: number;
}

const getAircraftIcon = (type: AircraftType) => {
  switch (type) {
    case AircraftType.LARGE_JET:
      return <Plane size={18} />;
    case AircraftType.SMALL_JET:
      return <PlaneTakeoff size={18} />;
    case AircraftType.LIGHT_AIRCRAFT:
      return <PlaneTakeoff size={18} />;
    case AircraftType.ROTARY_WING:
      return <Helicopter size={18} />;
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
  [AircraftType.LARGE_JET]: { label: "Large Jets", color: "#0078ff" },
  [AircraftType.SMALL_JET]: { label: "Small Jets", color: "#00c896" },
  [AircraftType.LIGHT_AIRCRAFT]: { label: "Light Aircraft", color: "#64c864" },
  [AircraftType.ROTARY_WING]: { label: "Rotary Wing", color: "#ff9600" },
  [AircraftType.MILITARY]: { label: "Military", color: "#ff3232" },
  [AircraftType.UNKNOWN]: { label: "Unknown", color: "#969696" },
};

export const AircraftControls: React.FC<AircraftControlsProps> = ({
  selectedTypes,
  onTypeToggle,
  showLabels,
  onToggleLabels,
  showTrajectories,
  onToggleTrajectories,
  showFlightPaths,
  onToggleFlightPaths,
  aircraftCount,
}) => {
  return (
    <div className="aircraft-controls">
      <div className="control-section">
        <h3>Aircraft Count: {aircraftCount}</h3>
      </div>

      <div className="control-section">
        <h3>Aircraft Types</h3>
        <div className="type-filters">
          {Object.entries(AIRCRAFT_TYPE_INFO).map(([type, info]) => {
            const isSelected = selectedTypes.has(type as AircraftType);
            return (
              <button
                key={type}
                className={`type-filter-btn ${isSelected ? "active" : ""}`}
                onClick={() => onTypeToggle(type as AircraftType)}
                style={{
                  borderColor: isSelected ? info.color : "#444",
                  backgroundColor: isSelected
                    ? `${info.color}22`
                    : "transparent",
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

      <div className="control-section">
        <h3>Display Options</h3>
        <div className="display-options">
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showLabels}
              onChange={onToggleLabels}
            />
            <span>Show Labels</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showTrajectories}
              onChange={onToggleTrajectories}
            />
            <span>Show Trajectories</span>
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={showFlightPaths}
              onChange={onToggleFlightPaths}
            />
            <span>Show Flight Paths</span>
          </label>
        </div>
      </div>

      <div className="control-section legend">
        <h3>Legend</h3>
        <div className="legend-items">
          {Object.entries(AIRCRAFT_TYPE_INFO).map(([type, info]) => (
            <div key={type} className="legend-item">
              <span
                className="legend-color"
                style={{ backgroundColor: info.color }}
              />
              <span className="legend-label">{info.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AircraftControls;
