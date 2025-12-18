import { Aircraft } from "../types/aircraft";
import { transformBackendAircraft } from "./apiUtils";

type Bounds = {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
};

type SnapshotHandler = (aircraft: Aircraft[]) => void;
type Status = "connecting" | "connected" | "reconnecting" | "disconnected";
type StatusHandler = (status: Status) => void;

function toWebSocketUrl(httpUrl: string): string {
  if (httpUrl.startsWith("https://")) return httpUrl.replace("https://", "wss://");
  if (httpUrl.startsWith("http://")) return httpUrl.replace("http://", "ws://");
  return httpUrl;
}

export function createAircraftWebSocketClient(backendUrl: string) {
  const wsUrl = `${toWebSocketUrl(backendUrl)}/ws/aircraft`;

  let socket: WebSocket | null = null;

  let snapshotHandlers: SnapshotHandler[] = [];
  let statusHandlers: StatusHandler[] = [];

  // Backpressure: keep only the latest snapshot, process at most once per frame.
  let latestSnapshot: Aircraft[] | null = null;
  let flushScheduled = false;

  // Reconnect control
  let manuallyClosed = false;
  let reconnectAttempt = 0;
  let reconnectTimer: number | null = null;
  let status: Status = "disconnected";

  // Keep last bounds so we can re-send after reconnect
  let desiredBounds: Bounds | null = null;

  const setStatus = (next: Status) => {
    status = next;
    for (const handler of statusHandlers) handler(next);
  };

  const scheduleFlush = () => {
    if (flushScheduled) return;
    flushScheduled = true;

    requestAnimationFrame(() => {
      flushScheduled = false;
      if (!latestSnapshot) return;

      const snapshotToEmit = latestSnapshot;
      latestSnapshot = null;

      for (const handler of snapshotHandlers) {
        try {
          handler(snapshotToEmit);
        } catch (err) {
          console.error("[WS] Snapshot handler error:", err);
        }
      }
    });
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const computeBackoffMs = (attempt: number) => {
    // Exponential backoff w/ cap + jitter
    const base = Math.min(15000, 500 * 2 ** attempt);
    const jitter = Math.floor(Math.random() * 250);
    return base + jitter;
  };

  const sendDesiredBoundsIfAny = () => {
    if (!desiredBounds) return;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    const message = {
      type: "set_bounds",
      bounds: {
        minLat: desiredBounds.minLat,
        maxLat: desiredBounds.maxLat,
        minLon: desiredBounds.minLon,
        maxLon: desiredBounds.maxLon,
      },
    };

    try {
      socket.send(JSON.stringify(message));
    } catch (err) {
      console.error("[WS] Failed to send bounds:", err);
    }
  };

  const startReconnectLoop = () => {
    if (manuallyClosed) return;

    clearReconnectTimer();
    setStatus("reconnecting");

    const delay = computeBackoffMs(reconnectAttempt);
    reconnectAttempt += 1;

    reconnectTimer = window.setTimeout(() => {
      connect();
    }, delay);
  };

  const connect = () => {
    if (manuallyClosed) return;

    if (
      socket &&
      (socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    clearReconnectTimer();
    setStatus(reconnectAttempt > 0 ? "reconnecting" : "connecting");

    socket = new WebSocket(wsUrl);

    socket.onopen = () => {
      reconnectAttempt = 0;
      setStatus("connected");
      sendDesiredBoundsIfAny();
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === "snapshot" && Array.isArray(data.aircraft)) {
          const aircraftList: Aircraft[] = [];

          for (const backendAc of data.aircraft) {
            const transformed = transformBackendAircraft(backendAc);
            if (transformed) aircraftList.push(transformed);
          }

          // Backpressure: overwrite + flush once/frame
          latestSnapshot = aircraftList;
          scheduleFlush();
          return;
        }

        if (data.type === "error" && typeof data.message === "string") {
          console.error("[WS] Backend error message:", data.message);
          return;
        }
      } catch (err) {
        console.error("[WS] Failed to process message:", err);
      }
    };

    socket.onerror = (event) => {
      // onclose will handle reconnect
      console.error("[WS] WebSocket error:", event);
    };

    socket.onclose = (event) => {
      socket = null;

      if (manuallyClosed) {
        setStatus("disconnected");
        return;
      }

      console.warn("[WS] WebSocket closed:", event.code, event.reason);
      startReconnectLoop();
    };
  };

  const disconnect = () => {
    manuallyClosed = true;
    clearReconnectTimer();

    if (socket) {
      try {
        socket.close();
      } catch {
        // ignore
      }
      socket = null;
    }

    setStatus("disconnected");
  };

  const setBounds = (bounds: Bounds) => {
    desiredBounds = bounds;

    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    sendDesiredBoundsIfAny();
  };

  const onSnapshot = (handler: SnapshotHandler) => {
    snapshotHandlers.push(handler);
    return () => {
      snapshotHandlers = snapshotHandlers.filter((h) => h !== handler);
    };
  };

  const onStatus = (handler: StatusHandler) => {
    statusHandlers.push(handler);
    // immediately emit current status so UI can render correctly
    handler(status);
    return () => {
      statusHandlers = statusHandlers.filter((h) => h !== handler);
    };
  };

  const start = () => {
    manuallyClosed = false;
    connect();
  };

  return {
    connect: start,
    disconnect,
    setBounds,
    onSnapshot,
    onStatus,
  };
}
