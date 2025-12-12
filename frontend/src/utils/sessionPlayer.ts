import { Aircraft } from '../types/aircraft';
import { CollisionWarning } from './collisionDetection';
import { RecordedSession } from './sessionRecorder';

export type PlaybackSpeed = 0.5 | 1 | 2 | 4 | 8;

export interface PlaybackState {
  isPlaying: boolean;
  isPaused: boolean;
  currentSnapshotIndex: number;
  totalSnapshots: number;
  currentTime: number;
  totalDuration: number;
  speed: PlaybackSpeed;
  session: RecordedSession | null;
}

class SessionPlayer {
  private session: RecordedSession | null = null;
  private currentIndex = 0;
  private isPlaying = false;
  private isPaused = false;
  private playbackSpeed: PlaybackSpeed = 1;
  private playbackInterval: number | null = null;
  private onSnapshotCallback: ((aircraft: Aircraft[], warnings: CollisionWarning[]) => void) | null = null;
  private onStateChangeCallback: ((state: PlaybackState) => void) | null = null;

  loadSession(session: RecordedSession): void {
    this.session = session;
    this.currentIndex = 0;
    this.isPlaying = false;
    this.isPaused = false;
    this.notifyStateChange();
  }

  play(): void {
    if (!this.session || this.session.snapshots.length === 0) {
      console.warn('No session loaded or session is empty');
      return;
    }

    if (this.isPlaying && !this.isPaused) {
      console.warn('Already playing');
      return;
    }

    //if at the end resart from beginning
    if (this.currentIndex >= this.session.snapshots.length - 1) {
      this.currentIndex = 0;
    }

    this.isPlaying = true;
    this.isPaused = false;
    this.startPlayback();
    this.notifyStateChange();
  }

  pause(): void {
    if (!this.isPlaying || this.isPaused) return;

    this.isPaused = true;
    this.stopPlayback();
    this.notifyStateChange();
  }

  resume(): void {
    if (!this.isPaused) return;

    this.isPaused = false;
    this.startPlayback();
    this.notifyStateChange();
  }

  stop(): void {
    this.isPlaying = false;
    this.isPaused = false;
    this.currentIndex = 0;
    this.stopPlayback();
    this.notifyStateChange();
  }

  private startPlayback(): void {
    if (!this.session) return;

    this.stopPlayback();

    const avgInterval = this.calculateAverageInterval();
    const interval = avgInterval / this.playbackSpeed;

    this.playbackInterval = window.setInterval(() => {
      this.playNextSnapshot();
    }, interval);

    //play current snapshot immediately
    this.playCurrentSnapshot();
  }

  private stopPlayback(): void {
    if (this.playbackInterval !== null) {
      clearInterval(this.playbackInterval);
      this.playbackInterval = null;
    }
  }

  private calculateAverageInterval(): number {
    if (!this.session || this.session.snapshots.length < 2) return 5000;

    const totalTime = this.session.endTime - this.session.startTime;
    const avgInterval = totalTime / (this.session.snapshots.length - 1);
    
    return Math.max(100, avgInterval); 
  }

  private playNextSnapshot(): void {
    if (!this.session) return;

    this.currentIndex++;

    if (this.currentIndex >= this.session.snapshots.length) {
      this.stop();
      return;
    }

    this.playCurrentSnapshot();
    this.notifyStateChange();
  }

  private playCurrentSnapshot(): void {
    if (!this.session || !this.onSnapshotCallback) return;

    const snapshot = this.session.snapshots[this.currentIndex];
    if (snapshot) {
      this.onSnapshotCallback(snapshot.aircraft, snapshot.collisionWarnings);
    }
  }

  seekTo(index: number): void {
    if (!this.session) return;

    this.currentIndex = Math.max(0, Math.min(index, this.session.snapshots.length - 1));
    this.playCurrentSnapshot();
    this.notifyStateChange();
  }

  seekToTime(timeMs: number): void {
    if (!this.session) return;

    const sessionStartTime = this.session.snapshots[0]?.timestamp || 0;
    const targetTime = sessionStartTime + timeMs;

    //clostest snap
    let closestIndex = 0;
    let closestDiff = Infinity;

    this.session.snapshots.forEach((snapshot, index) => {
      const diff = Math.abs(snapshot.timestamp - targetTime);
      if (diff < closestDiff) {
        closestDiff = diff;
        closestIndex = index;
      }
    });

    this.seekTo(closestIndex);
  }

  setSpeed(speed: PlaybackSpeed): void {
    this.playbackSpeed = speed;
    
    if (this.isPlaying && !this.isPaused) {
      this.startPlayback();
    }
    
    this.notifyStateChange();
  }

  skipForward(seconds: number = 10): void {
    if (!this.session) return;

    const currentTime = this.getCurrentTime();
    this.seekToTime(currentTime + seconds * 1000);
  }

  skipBackward(seconds: number = 10): void {
    if (!this.session) return;

    const currentTime = this.getCurrentTime();
    this.seekToTime(Math.max(0, currentTime - seconds * 1000));
  }

  onSnapshot(callback: (aircraft: Aircraft[], warnings: CollisionWarning[]) => void): void {
    this.onSnapshotCallback = callback;
  }

  onStateChange(callback: (state: PlaybackState) => void): void {
    this.onStateChangeCallback = callback;
  }

  private notifyStateChange(): void {
    if (this.onStateChangeCallback) {
      this.onStateChangeCallback(this.getState());
    }
  }

  getState(): PlaybackState {
    return {
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      currentSnapshotIndex: this.currentIndex,
      totalSnapshots: this.session?.snapshots.length || 0,
      currentTime: this.getCurrentTime(),
      totalDuration: this.session?.duration || 0,
      speed: this.playbackSpeed,
      session: this.session
    };
  }

  private getCurrentTime(): number {
    if (!this.session || this.session.snapshots.length === 0) return 0;

    const startTime = this.session.snapshots[0].timestamp;
    const currentSnapshot = this.session.snapshots[this.currentIndex];
    
    return currentSnapshot ? currentSnapshot.timestamp - startTime : 0;
  }

  unload(): void {
    this.stop();
    this.session = null;
    this.onSnapshotCallback = null;
    this.onStateChangeCallback = null;
  }
}

export const sessionPlayer = new SessionPlayer();
