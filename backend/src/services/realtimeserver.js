import { WebSocketServer } from 'ws';

import { setBroadcaster } from './realtime.js';

const WS_PATHS = new Set(['/ws', '/api/ws']);
const HEARTBEAT_MS = 30000;

/**
 * Opens the WebSocket endpoint (/ws) on the existing HTTP server and wires it
 * to broadcastDataChanged(). The message is {"type":"data-changed","version":N}
 * - the exact shape the Flutter app and the desktop app already listen for.
 */
export function attachRealtime(server) {
    const wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request, socket, head) => {
        const { pathname } = new URL(request.url, 'http://localhost');

        if (!WS_PATHS.has(pathname)) {
            socket.destroy();
            return;
        }

        wss.handleUpgrade(request, socket, head, client => {
            wss.emit('connection', client, request);
        });
    });

    wss.on('connection', client => {
        client.isAlive = true;
        client.on('pong', () => {
            client.isAlive = true;
        });
        client.on('error', () => {});
    });

    setBroadcaster(version => {
        const message = JSON.stringify({ type: 'data-changed', version });

        for (const client of wss.clients) {
            if (client.readyState === 1) client.send(message);
        }
    });

    // Drop dead connections (phone left the Wi-Fi without closing the socket).
    const heartbeat = setInterval(() => {
        for (const client of wss.clients) {
            if (!client.isAlive) {
                client.terminate();
                continue;
            }
            client.isAlive = false;
            client.ping();
        }
    }, HEARTBEAT_MS);
    heartbeat.unref();

    return wss;
}