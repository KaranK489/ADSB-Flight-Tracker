import React, { useState, useEffect } from "react";
import {
  Radio,
  Square,
  BarChart3,
  Plane,
  Clock,
  Download,
  Trash2,
  X,
} from "lucide-react";
import { sessionRecorder, RecordedSession } from "../utils/sessionRecorder";
import { sessionPlayer } from "../utils/sessionPlayer";
import "../styles/RecordingPanel.css";

interface RecordingPanelProps {
  onLoadSession: (session: RecordedSession | null) => void;
  isReplayMode: boolean;
  onClose?: () => void;
}

export const RecordingPanel: React.FC<RecordingPanelProps> = ({
  onLoadSession,
  isReplayMode,
  onClose,
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [snapshotCount, setSnapshotCount] = useState(0);
  const [sessions, setSessions] = useState<RecordedSession[]>([]);
  const [sessionName, setSessionName] = useState("");

  useEffect(() => {
    const interval = setInterval(() => {
      const status = sessionRecorder.getRecordingStatus();
      setIsRecording(status.isRecording);
      setSnapshotCount(status.snapshotCount);
    }, 500);

    loadSessions();

    return () => clearInterval(interval);
  }, []);

  const loadSessions = async () => {
    const allSessions = await sessionRecorder.getAllSessions();
    setSessions(allSessions);
  };

  const handleStartRecording = () => {
    const name = sessionName.trim();
    if (!name) {
      alert("Please enter a session name");
      return;
    }
    sessionRecorder.startRecording(name);
    setSessionName("");
  };

  const handleStopRecording = async () => {
    await sessionRecorder.stopRecording();
    await loadSessions();
  };

  const handlePlaySession = async (session: RecordedSession) => {
    sessionPlayer.loadSession(session);
    onLoadSession(session);
  };

  const handleDeleteSession = async (
    sessionId: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    if (confirm("Delete this session?")) {
      await sessionRecorder.deleteSession(sessionId);
      await loadSessions();
    }
  };

  const handleExportSession = async (
    session: RecordedSession,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const blob = await sessionRecorder.exportSession(session.id);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${session.name.replace(/[^a-z0-9]/gi, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSession = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const session = await sessionRecorder.importSession(file);
      await loadSessions();
      alert(`Session "${session.name}" imported successfully!`);
    } catch (error) {
      alert("Failed to import session. Invalid file format.");
    }

    e.target.value = "";
  };

  const formatDuration = (ms: number): string => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
      return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds % 60}s`;
    } else {
      return `${seconds}s`;
    }
  };

  return (
    <div className="recording-panel">
      <div className="recording-header">
        <h3>Session Recording</h3>
        {onClose && (
          <button className="close-button" onClick={onClose} title="Close">
            <X size={18} />
          </button>
        )}
      </div>

      {!isReplayMode && (
        <div className="recording-controls">
          {!isRecording ? (
            <div className="start-recording">
              <input
                type="text"
                placeholder="Session name (required)"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                className="session-name-input"
                maxLength={50}
                required
              />
              <button
                onClick={handleStartRecording}
                className="btn btn-record"
                disabled={!sessionName.trim()}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Radio
                  size={18}
                  style={{ marginRight: "8px", flexShrink: 0 }}
                />
                Start Recording
              </button>
            </div>
          ) : (
            <div className="recording-status">
              <div className="recording-indicator">
                <span className="recording-dot"></span>
                <span>Recording...</span>
              </div>
              <div className="snapshot-count">{snapshotCount} snapshots</div>
              <button
                onClick={handleStopRecording}
                className="btn btn-stop"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Square
                  size={18}
                  style={{ marginRight: "8px", flexShrink: 0 }}
                />
                Stop Recording
              </button>
            </div>
          )}
        </div>
      )}

      <div className="sessions-section">
        <h4 className="sessions-title">Saved Sessions ({sessions.length})</h4>
        <div className="sessions-list">
          {sessions.length === 0 ? (
            <div className="no-sessions">
              <p>No recorded sessions yet</p>
              <p className="subtext">Start recording to save traffic data</p>
            </div>
          ) : (
            <>
              <div className="import-section">
                <label className="btn btn-import">
                  Import Session
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleImportSession}
                    style={{ display: "none" }}
                  />
                </label>
              </div>

              {sessions.map((session) => (
                <div
                  key={session.id}
                  className="session-card"
                  onClick={() => handlePlaySession(session)}
                >
                  <div className="session-info">
                    <div className="session-name">{session.name}</div>
                    <div className="session-meta">
                      <span className="session-meta-item">
                        <Clock size={14} style={{ flexShrink: 0 }} />
                        {formatDuration(session.duration)}
                      </span>
                      <span className="session-meta-item">
                        <BarChart3 size={14} style={{ flexShrink: 0 }} />
                        {session.snapshotCount} snapshots
                      </span>
                      <span className="session-meta-item">
                        <Plane size={14} style={{ flexShrink: 0 }} />
                        {session.aircraftCount} aircraft
                      </span>
                    </div>
                    <div className="session-date">
                      {new Date(session.startTime).toLocaleString()}
                    </div>
                  </div>
                  <div className="session-actions">
                    <button
                      onClick={(e) => handleExportSession(session, e)}
                      className="btn-icon"
                      title="Export"
                    >
                      <Download size={18} />
                    </button>
                    <button
                      onClick={(e) => handleDeleteSession(session.id, e)}
                      className="btn-icon"
                      title="Delete"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
