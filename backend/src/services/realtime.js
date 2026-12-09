/**
 * Hook for "data changed" notifications.
 *
 * Today nothing listens, so broadcastDataChanged() does nothing. When the
 * mobile sync is added (WebSocket /ws), server.js calls setBroadcaster() once
 * and every route that already calls broadcastDataChanged() starts notifying
 * connected clients without being edited again.
 */
let broadcaster = null;

export function setBroadcaster(fn) {
    broadcaster = fn;
}

export function broadcastDataChanged() {
    try {
        broadcaster?.();
    } catch (error) {
        console.error('Realtime broadcast failed:', error.message);
    }
}
