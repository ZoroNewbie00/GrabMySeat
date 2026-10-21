import { useState, useEffect, useRef } from "react";
import { seatStreamUrl } from "../services/seatService";

/**
 * Hook for subscribing to public SSE stream of seat status changes.
 *
 * @param {number|null} showId
 * @param {{ onUpdate?: (event: any) => void, onReconnect?: () => void }} [options]
 * @returns {{ connectionStatus: "idle" | "connecting" | "live" | "reconnecting" | "error" }}
 */
export function useSeatStream(showId, options = {}) {
  const [connectionStatus, setConnectionStatus] = useState("idle");
  const onUpdateRef = useRef(options.onUpdate);
  onUpdateRef.current = options.onUpdate;

  const onReconnectRef = useRef(options.onReconnect);
  onReconnectRef.current = options.onReconnect;

  useEffect(() => {
    if (!showId) {
      setConnectionStatus("idle");
      return;
    }

    let eventSource = null;
    let reconnectTimeout = null;
    let didConnectOnce = false;
    let isCleanedUp = false;

    const connect = () => {
      if (isCleanedUp) return;
      setConnectionStatus(didConnectOnce ? "reconnecting" : "connecting");

      try {
        const url = seatStreamUrl(showId);
        eventSource = new EventSource(url);

        eventSource.onopen = () => {
          if (isCleanedUp) return;
          if (didConnectOnce && onReconnectRef.current) {
            onReconnectRef.current();
          }
          didConnectOnce = true;
          setConnectionStatus("live");
        };

        // Backend emits "seat_update" events
        eventSource.addEventListener("seat_update", (e) => {
          if (isCleanedUp) return;
          try {
            const data = JSON.parse(e.data);
            if (onUpdateRef.current) {
              onUpdateRef.current(data);
            }
          } catch (err) {
            console.error("Failed to parse seat_update SSE payload", err);
          }
        });

        eventSource.onerror = () => {
          if (isCleanedUp) return;
          eventSource.close();
          setConnectionStatus("reconnecting");
          // Reconnect with backoff
          reconnectTimeout = setTimeout(connect, 3000);
        };
      } catch (err) {
        if (!isCleanedUp) {
          setConnectionStatus("error");
          reconnectTimeout = setTimeout(connect, 5000);
        }
      }
    };

    connect();

    return () => {
      isCleanedUp = true;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (eventSource) {
        eventSource.close();
      }
      setConnectionStatus("idle");
    };
  }, [showId]);

  return { connectionStatus };
}

export default useSeatStream;
