import { Aircraft } from "../types/aircraft";
import { transformBackendAircraft } from "./apiUtils";

type Bounds = {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
};

type SnapshotHandler = (aircraft: Aircraft[]) => void;

function toWebSocketUrl(httpUrl: string): string {
  if (httpUrl.startsWith("https://")) {
    return httpUrl.replace("https://", "wss://");
  }
  if (httpUrl.startsWith("http://")) {
    return httpUrl.replace("http://", "ws://");
  }
  return httpUrl;
}

export function createAircraftWebSocketClient(backendUrl: string) {
  const wsUrl = `${toWebSocketUrl(backendUrl)}/ws/aircraft`;

  let socket: WebSocket | null = null;
  let snapshotHandlers: SnapshotHandler[] = [];

  const connect = () => {
    if (
      socket &&
      (socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    socket = new WebSocket(wsUrl);

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === "snapshot" && Array.isArray(data.aircraft)) {
          const aircraftList: Aircraft[] = [];

          for (const backendAc of data.aircraft) {
            const transformed = transformBackendAircraft(backendAc);
            if (transformed) {
              aircraftList.push(transformed);
            }
          }

          snapshotHandlers.forEach((handler) => handler(aircraftList));
        } else if (data.type === "error" && typeof data.message === "string") {
          console.error("[WS] Backend error message:", data.message);
        }
      } catch (err) {
        console.error("[WS] Failed to process message:", err);
      }
    };

    socket.onerror = (event) => {
      console.error("[WS] WebSocket error:", event);
    };

    socket.onclose = (event) => {
      console.warn("[WS] WebSocket closed:", event.code, event.reason);
    };
  };

  const disconnect = () => {
    if (socket) {
      socket.close();
      socket = null;
    }
  };

  const setBounds = (bounds: Bounds) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    const message = {
      type: "set_bounds",
      bounds: {
        minLat: bounds.minLat,
        maxLat: bounds.maxLat,
        minLon: bounds.minLon,
        maxLon: bounds.maxLon,
      },
    };

    socket.send(JSON.stringify(message));
  };

  const onSnapshot = (handler: SnapshotHandler) => {
    snapshotHandlers.push(handler);

    return () => {
      snapshotHandlers = snapshotHandlers.filter((h) => h !== handler);
    };
  };

  return {
    connect,
    disconnect,
    setBounds,
    onSnapshot,
  };
}
