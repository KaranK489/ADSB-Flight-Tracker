import React, { useState, useEffect } from "react";
import { Play, Pause, Square, SkipBack, SkipForward, X } from "lucide-react";
import {
  sessionPlayer,
  PlaybackState,
  PlaybackSpeed,
} from "../utils/sessionPlayer";
import "../styles/PlaybackControls.css";

interface PlaybackControlsProps {
  onExit: () => void;
}

export const PlaybackControls: React.FC<PlaybackControlsProps> = ({
  onExit,
}) => {
  const [playbackState, setPlaybackState] = useState<PlaybackState>(
    sessionPlayer.getState()
  );

  useEffect(() => {
    sessionPlayer.onStateChange(setPlaybackState);

    return () => {
      sessionPlayer.onStateChange(() => {});
    };
  }, []);

  const handlePlayPause = () => {
    if (playbackState.isPlaying && !playbackState.isPaused) {
      sessionPlayer.pause();
    } else if (playbackState.isPaused) {
      sessionPlayer.resume();
    } else {
      sessionPlayer.play();
    }
  };

  const handleStop = () => {
    sessionPlayer.stop();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const index = parseInt(e.target.value);
    sessionPlayer.seekTo(index);
  };

  const handleSpeedChange = () => {
    const speeds: PlaybackSpeed[] = [0.5, 1, 2, 4, 8];
    const currentIndex = speeds.indexOf(playbackState.speed);
    const nextIndex = (currentIndex + 1) % speeds.length;
    sessionPlayer.setSpeed(speeds[nextIndex]);
  };

  const handleSkipBackward = () => {
    sessionPlayer.skipBackward(10);
  };

  const handleSkipForward = () => {
    sessionPlayer.skipForward(10);
  };

  const formatTime = (ms: number): string => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes}:${secs.toString().padStart(2, "0")}`;
  };

  const progress =
    playbackState.totalSnapshots > 0
      ? (playbackState.currentSnapshotIndex /
          (playbackState.totalSnapshots - 1)) *
        100
      : 0;

  return (
    <div className="playback-controls">
      <div className="playback-header">
        <div className="session-info">
          <span
            className="replay-badge"
            style={{ display: "flex", alignItems: "center", gap: "6px" }}
          >
            <Play size={14} />
            REPLAY MODE
          </span>
          <span className="session-title">
            {playbackState.session?.name || "No Session"}
          </span>
        </div>
        <button
          onClick={onExit}
          className="btn-exit"
          title="Exit Replay"
          style={{ display: "flex", alignItems: "center", gap: "6px" }}
        >
          <X size={16} />
          Exit Replay
        </button>
      </div>

      <div className="playback-timeline">
        <div className="timeline-info">
          <span className="current-time">
            {formatTime(playbackState.currentTime)}
          </span>
          <span className="snapshot-info">
            Snapshot {playbackState.currentSnapshotIndex + 1} /{" "}
            {playbackState.totalSnapshots}
          </span>
          <span className="total-time">
            {formatTime(playbackState.totalDuration)}
          </span>
        </div>

        <div className="timeline-slider-container">
          <input
            type="range"
            min="0"
            max={Math.max(0, playbackState.totalSnapshots - 1)}
            value={playbackState.currentSnapshotIndex}
            onChange={handleSeek}
            className="timeline-slider"
            style={{
              background: `linear-gradient(to right, #0078ff ${progress}%, #333 ${progress}%)`,
            }}
          />
        </div>
      </div>

      <div className="playback-buttons">
        <button
          onClick={handleSkipBackward}
          className="btn-control"
          title="Skip backward 10s"
          disabled={playbackState.currentSnapshotIndex === 0}
        >
          <SkipBack size={20} />
        </button>

        <button
          onClick={handlePlayPause}
          className="btn-control btn-play-pause"
          title={
            playbackState.isPlaying && !playbackState.isPaused
              ? "Pause"
              : "Play"
          }
        >
          {playbackState.isPlaying && !playbackState.isPaused ? (
            <Pause size={20} />
          ) : (
            <Play size={20} />
          )}
        </button>

        <button
          onClick={handleStop}
          className="btn-control"
          title="Stop"
          disabled={
            !playbackState.isPlaying && playbackState.currentSnapshotIndex === 0
          }
        >
          <Square size={20} />
        </button>

        <button
          onClick={handleSkipForward}
          className="btn-control"
          title="Skip forward 10s"
          disabled={
            playbackState.currentSnapshotIndex >=
            playbackState.totalSnapshots - 1
          }
        >
          <SkipForward size={20} />
        </button>

        <button
          onClick={handleSpeedChange}
          className="btn-speed"
          title="Change playback speed"
        >
          {playbackState.speed}x
        </button>
      </div>
    </div>
  );
};
