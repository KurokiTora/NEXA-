import { useEffect, useState } from "react";
import {
  getRealtimeStatus,
  subscribeToRealtimeStatus,
  type RealtimeStatus,
} from "../lib/realtime";

/**
 * Live transport status for the header badge. Updates when the WebSocket
 * connects/drops, or when the polling fallback takes over.
 */
export function useRealtimeStatus(): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>(getRealtimeStatus);

  useEffect(() => subscribeToRealtimeStatus(setStatus), []);

  return status;
}
