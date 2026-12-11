/**
 * Shared "data changed" signal for the desktop and mobile apps.
 *
 * - getDataVersion()       -> number served by GET /meta/version
 * - broadcastDataChanged() -> bumps the version and pushes it over /ws
 *
 * Both clients only compare the version with the last one they saw; any
 * difference means "fetch the data again".
 */

let broadcaster = null;

// Starts from the boot time (seconds) so the number keeps growing across
// restarts and never repeats a value a client may have stored.
let version = Math.floor(Date.now() / 1000);

export function getDataVersion() {
    return version;
}

export function setBroadcaster(fn) {
    broadcaster = fn;
}

export function broadcastDataChanged() {
    version += 1;

    try {
        broadcaster?.(version);
    } catch (error) {
        console.error('Realtime broadcast failed:', error.message);
    }

    return version;
}