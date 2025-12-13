import { Map as MapIcon, AlertTriangle } from "lucide-react";
import "./BackendErrorScreen.css";

export type ErrorType = "backend" | "mapbox";

interface ErrorScreenProps {
  errorType: ErrorType;
  title: string;
  message: string;
  error: string;
  details?: { label: string; value: string }[];
  onRetry?: () => void;
  showRetry?: boolean;
  helpText?: string;
}

export function BackendErrorScreen({
  errorType,
  title,
  message,
  error,
  details = [],
  onRetry,
  showRetry = true,
  helpText,
}: ErrorScreenProps) {
  const getIcon = () => {
    if (errorType === "mapbox") return <MapIcon size={48} />;
    return <AlertTriangle size={48} />;
  };

  const getDefaultHelpText = () => {
    if (errorType === "mapbox") {
      return "Please set a valid Mapbox access token in the VITE_MAPBOX_TOKEN environment variable.";
    }
    return "Please ensure the backend server is running and accessible.";
  };

  return (
    <div className="backend-error-screen">
      <div className="error-content">
        <div
          className="error-icon"
          style={{
            display: "flex",
            justifyContent: "center",
            color: "currentColor",
          }}
        >
          {getIcon()}
        </div>
        <h1>{title}</h1>
        <p className="error-message">{message}</p>
        <div className="error-details">
          {details.map((detail, index) => (
            <p key={index}>
              <strong>{detail.label}:</strong> {detail.value}
            </p>
          ))}
          <p>
            <strong>Error:</strong> {error}
          </p>
        </div>
        {showRetry && onRetry && (
          <div className="error-actions">
            <button onClick={onRetry} className="retry-button">
              {errorType === "mapbox" ? "Retry Validation" : "Retry Connection"}
            </button>
          </div>
        )}
        <div className="error-help">
          <p>{helpText || getDefaultHelpText()}</p>
        </div>
      </div>
    </div>
  );
}
