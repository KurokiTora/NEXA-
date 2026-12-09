import { API_BASE } from "./api";

type Listener = () => void;

export type RealtimeStatus = "connecting" | "live" | "polling" | "offline";
type StatusListener = (status: RealtimeStatus) => void;

/**
 * Keeps the lecturer web app in sync with the shared database.
 *
 * The backend broadcasts `data-changed` over WebSocket whenever another
 * client writes something. A small `/meta/version` poll is kept as a fallback
 * for networks that block WebSockets. Pages subscribe with
 * `useDataRevision()` and refetch when the revision changes.
 */

const listeners = new Set<Listener>();
const statusListeners = new Set<StatusListener>();

let status: RealtimeStatus = "connecting";
let lastPollOk = false;
let started = false;
let socket: WebSocket | null = null;
let reconnectTimer: number | undefined;
let pollTimer: number | undefined;
let refreshTimer: number | undefined;
let attempts = 0;
let lastVersion: number | null = null;
let hasConnectedBefore = false;

function setStatus(next: RealtimeStatus) {
  if (status === next) return;
  status = next;
  for (const listener of statusListeners) listener(status);
}

/** Current transport health, for the "Live sync" badge in the header. */
export function getRealtimeStatus(): RealtimeStatus {
  return status;
}

/** Subscribe to transport changes. Calls back immediately with the current state. */
export function subscribeToRealtimeStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(status);
  return () => {
    statusListeners.delete(listener);
  };
}

function notify() {
  if (refreshTimer !== undefined) return;
  // Collapse bursts of writes into one refetch.
  refreshTimer = window.setTimeout(() => {
    refreshTimer = undefined;
    for (const listener of listeners) {
      listener();
    }
  }, 150);
}

function versionFrom(raw: string): number | null {
  try {
    const data = JSON.parse(raw) as { version?: unknown };
    const value = data.version;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const parsed = Number(value);
      return Number.isFinite(parsed) ? parsed : null;
    }
  } catch {
    // Not JSON, or an older backend.
  }
  return null;
}

function connect() {
  if (socket) return;

  try {
    socket = new WebSocket(`${API_BASE.replace(/^http/, "ws")}/ws`);
  } catch {
    socket = null;
    setStatus(lastPollOk ? "polling" : "offline");
    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    attempts = 0;
    setStatus("live");
    if (hasConnectedBefore) {
      // Catch up on anything that changed while we were disconnected.
      notify();
    }
    hasConnectedBefore = true;
  };

  socket.onmessage = (event) => {
    if (typeof event.data !== "string") return;
    const version = versionFrom(event.data);
    if (version !== null) lastVersion = version;
    if (event.data.includes("data-changed")) notify();
  };

  socket.onerror = () => {
    // `onclose` follows and schedules the reconnect.
  };

  socket.onclose = () => {
    socket = null;
    // Polling still covers writes while the socket reconnects.
    setStatus(lastPollOk ? "polling" : "offline");
    scheduleReconnect();
  };
}

function scheduleReconnect() {
  if (!started || reconnectTimer !== undefined) return;
  attempts += 1;
  const delay = attempts < 10 ? 1000 : 5000;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = undefined;
    connect();
  }, delay);
}

async function pollVersion() {
  try {
    const response = await fetch(`${API_BASE}/meta/version`, {
      cache: "no-store",
    });
    if (!response.ok) return;

    const body = (await response.json()) as { version?: unknown };
    const version =
      typeof body.version === "number" ? body.version : Number(body.version);
    if (!Number.isFinite(version)) return;

    const previous = lastVersion;
    lastVersion = version;

    lastPollOk = true;
    if (status !== "live") setStatus("polling");

    // First sample only records the baseline; later changes are real writes.
    if (previous !== null && previous !== version) notify();
  } catch {
    // Old backend or temporary network error; the socket still covers us.
    lastPollOk = false;
    if (!socket && status !== "offline") setStatus("offline");
  }
}

export function startRealtime() {
  if (started) return;
  started = true;
  setStatus("connecting");
  connect();
  void pollVersion();
  pollTimer = window.setInterval(() => {
    void pollVersion();
  }, 5000);
}

/** Subscribe a page to "another client changed the data" events. */
export function subscribeToDataChanges(listener: Listener): () => void {
  listeners.add(listener);
  startRealtime();
  if (document.visibilityState === "visible") {
    // Returning to the tab may have missed events while the socket slept.
    void pollVersion();
  }
  return () => {
    listeners.delete(listener);
  };
}

// Browsers throttle timers in hidden tabs, so check the version again as soon
// as the tab becomes visible instead of waiting for the next interval.
document.addEventListener("visibilitychange", () => {
  if (started && document.visibilityState === "visible") {
    void pollVersion();
  }
});

// Used by the layout on logout, so a stale socket is not left behind.
export function stopRealtime() {
  started = false;
  if (socket) {
    socket.close();
    socket = null;
  }
  if (reconnectTimer !== undefined) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
  }
  if (pollTimer !== undefined) {
    window.clearInterval(pollTimer);
    pollTimer = undefined;
  }
  if (refreshTimer !== undefined) {
    window.clearTimeout(refreshTimer);
    refreshTimer = undefined;
  }
  lastVersion = null;
  hasConnectedBefore = false;
  attempts = 0;
  lastPollOk = false;
  setStatus("offline");
}
