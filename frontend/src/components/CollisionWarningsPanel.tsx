import React from "react";
import { AlertTriangle, CheckCircle, ArrowLeftRight } from "lucide-react";
import {
  CollisionWarning,
  getRiskColor,
  formatTimeToConflict,
} from "../utils/collisionDetection";
import "../styles/CollisionWarnings.css";

interface CollisionWarningsPanelProps {
  warnings: CollisionWarning[];
  onSelectWarning: (warning: CollisionWarning | null) => void;
  selectedWarning: CollisionWarning | null;
}

export const CollisionWarningsPanel: React.FC<CollisionWarningsPanelProps> = ({
  warnings,
  onSelectWarning,
  selectedWarning,
}) => {
  const getSeverityLabel = (risk: number): string => {
    if (risk >= 90) return "CRITICAL";
    if (risk >= 70) return "HIGH";
    if (risk >= 50) return "MEDIUM";
    if (risk >= 30) return "LOW";
    return "MONITOR";
  };

  return (
    <div className="collision-warnings-panel">
      <div className="panel-header">
        <div className="warning-icon">
          <AlertTriangle size={24} />
        </div>
        <div className="panel-title">
          <h2>{warnings.length} Potential Conflicts</h2>
        </div>
      </div>

      <div className="warnings-list">
        {warnings.length === 0 ? (
          <div className="no-warnings">
            <div className="check-icon">
              <CheckCircle size={32} />
            </div>
            <p>No conflicts detected</p>
            <p className="subtext">All aircraft are safely separated</p>
          </div>
        ) : (
          warnings.map((warning) => {
            // Compare by aircraft IDs to handle regenerated warnings
            const isSelected =
              selectedWarning !== null &&
              ((selectedWarning.aircraft1.icao24 === warning.aircraft1.icao24 &&
                selectedWarning.aircraft2.icao24 ===
                  warning.aircraft2.icao24) ||
                (selectedWarning.aircraft1.icao24 ===
                  warning.aircraft2.icao24 &&
                  selectedWarning.aircraft2.icao24 ===
                    warning.aircraft1.icao24));
            const callsign1 =
              warning.aircraft1.callsign.trim() || warning.aircraft1.icao24;
            const callsign2 =
              warning.aircraft2.callsign.trim() || warning.aircraft2.icao24;
            const riskColor = getRiskColor(warning.riskPercentage);

            return (
              <div
                key={`${warning.aircraft1.icao24}-${warning.aircraft2.icao24}`}
                className={`warning-card ${isSelected ? "selected" : ""}`}
                onClick={() => onSelectWarning(isSelected ? null : warning)}
                style={{ borderLeftColor: riskColor }}
              >
                <div className="warning-header">
                  <div className="callsigns">
                    <span className="callsign">{callsign1}</span>
                    <span className="vs-symbol">
                      <ArrowLeftRight size={16} />
                    </span>
                    <span className="callsign">{callsign2}</span>
                  </div>
                  <div
                    className="risk-badge"
                    style={{ backgroundColor: riskColor }}
                  >
                    {warning.riskPercentage.toFixed(1)}%
                  </div>
                </div>

                <div className="warning-details">
                  <div className="detail-row">
                    <span className="detail-label">Risk:</span>
                    <span
                      className="detail-value severity"
                      style={{ color: riskColor }}
                    >
                      {getSeverityLabel(warning.riskPercentage)}
                    </span>
                  </div>

                  <div className="detail-row">
                    <span className="detail-label">CPA in:</span>
                    <span className="detail-value">
                      {formatTimeToConflict(warning.cpaTime)}
                    </span>
                  </div>

                  <div className="detail-row">
                    <span className="detail-label">H-Sep:</span>
                    <span className="detail-value">
                      {warning.horizontalSeparation.toFixed(1)} NM
                    </span>
                  </div>

                  <div className="detail-row">
                    <span className="detail-label">V-Sep:</span>
                    <span className="detail-value">
                      {Math.round(warning.verticalSeparation)} ft
                    </span>
                  </div>

                  <div className="aircraft-types">
                    <span className="type-tag">{warning.aircraft1.type}</span>
                    <span className="type-tag">{warning.aircraft2.type}</span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default CollisionWarningsPanel;
