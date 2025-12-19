import { Aircraft } from '../types/aircraft';
import { CollisionWarning } from './collisionDetection';

export interface SessionSnapshot {
  timestamp: number;
  aircraft: Aircraft[];
  collisionWarnings: CollisionWarning[];
}

export interface RecordedSession {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  duration: number;
  snapshotCount: number;
  aircraftCount: number;
  snapshots: SessionSnapshot[];
}

const DB_NAME = 'ADSBTrackingDB';
const DB_VERSION = 1;
const SESSIONS_STORE = 'sessions';

class SessionRecorder {
  private db: IDBDatabase | null = null;
  private isRecording = false;
  private currentSessionId: string | null = null;
  private currentSessionName: string = '';
  private currentSnapshots: SessionSnapshot[] = [];
  private sessionStartTime: number = 0;

  async initDB(): Promise<void> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        
        if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
          const objectStore = db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
          objectStore.createIndex('startTime', 'startTime', { unique: false });
          objectStore.createIndex('name', 'name', { unique: false });
        }
      };
    });
  }

  startRecording(sessionName: string): void {
    if (this.isRecording) {
      console.warn('Recording already in progress');
      return;
    }

    this.currentSessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.currentSessionName = sessionName;
    this.currentSnapshots = [];
    this.sessionStartTime = Date.now();
    this.isRecording = true;

    console.log(`✅ Recording started: ${sessionName}`);
  }

  recordSnapshot(aircraft: Aircraft[], collisionWarnings: CollisionWarning[]): void {
    if (!this.isRecording) return;

    const snapshot: SessionSnapshot = {
      timestamp: Date.now(),
      aircraft: JSON.parse(JSON.stringify(aircraft)),//clone
      collisionWarnings: JSON.parse(JSON.stringify(collisionWarnings))
    };

    this.currentSnapshots.push(snapshot);
  }

  async stopRecording(): Promise<RecordedSession | null> {
    if (!this.isRecording || !this.currentSessionId) {
      console.warn('No recording in progress');
      return null;
    }

    const endTime = Date.now();
    const session: RecordedSession = {
      id: this.currentSessionId,
      name: this.currentSessionName,
      startTime: this.sessionStartTime,
      endTime: endTime,
      duration: endTime - this.sessionStartTime,
      snapshotCount: this.currentSnapshots.length,
      aircraftCount: this.getUniqueAircraftCount(),
      snapshots: this.currentSnapshots
    };

    await this.saveSession(session);

    this.isRecording = false;
    this.currentSessionId = null;
    this.currentSessionName = '';
    this.currentSnapshots = [];
    this.sessionStartTime = 0;

    console.log(`✅ Recording stopped: ${session.name} (${session.snapshotCount} snapshots)`);
    return session;
  }

  private getUniqueAircraftCount(): number {
    const uniqueIcao24s = new Set<string>();
    this.currentSnapshots.forEach(snapshot => {
      snapshot.aircraft.forEach(ac => uniqueIcao24s.add(ac.icao24));
    });
    return uniqueIcao24s.size;
  }

  private async saveSession(session: RecordedSession): Promise<void> {
    if (!this.db) await this.initDB();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([SESSIONS_STORE], 'readwrite');
      const objectStore = transaction.objectStore(SESSIONS_STORE);
      const request = objectStore.add(session);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getAllSessions(): Promise<RecordedSession[]> {
    if (!this.db) await this.initDB();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([SESSIONS_STORE], 'readonly');
      const objectStore = transaction.objectStore(SESSIONS_STORE);
      const request = objectStore.getAll();

      request.onsuccess = () => {
        const sessions = request.result as RecordedSession[];
        //start time, desc
        sessions.sort((a, b) => b.startTime - a.startTime);
        resolve(sessions);
      };
      request.onerror = () => reject(request.error);
    });
  }

  async getSession(sessionId: string): Promise<RecordedSession | null> {
    if (!this.db) await this.initDB();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([SESSIONS_STORE], 'readonly');
      const objectStore = transaction.objectStore(SESSIONS_STORE);
      const request = objectStore.get(sessionId);

      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  }

  async deleteSession(sessionId: string): Promise<void> {
    if (!this.db) await this.initDB();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([SESSIONS_STORE], 'readwrite');
      const objectStore = transaction.objectStore(SESSIONS_STORE);
      const request = objectStore.delete(sessionId);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async exportSession(sessionId: string): Promise<Blob> {
    const session = await this.getSession(sessionId);
    if (!session) throw new Error('Session not found');

    const json = JSON.stringify(session, null, 2);
    return new Blob([json], { type: 'application/json' });
  }

  async importSession(jsonBlob: Blob): Promise<RecordedSession> {
    const text = await jsonBlob.text();
    const session = JSON.parse(text) as RecordedSession;
    
    //create new id
    session.id = `imported_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    await this.saveSession(session);
    return session;
  }

  getRecordingStatus(): { isRecording: boolean; sessionId: string | null; snapshotCount: number } {
    return {
      isRecording: this.isRecording,
      sessionId: this.currentSessionId,
      snapshotCount: this.currentSnapshots.length
    };
  }

  async clearAllSessions(): Promise<void> {
    if (!this.db) await this.initDB();

    return new Promise((resolve, reject) => {
      const transaction = this.db!.transaction([SESSIONS_STORE], 'readwrite');
      const objectStore = transaction.objectStore(SESSIONS_STORE);
      const request = objectStore.clear();

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }
}

export const sessionRecorder = new SessionRecorder();
