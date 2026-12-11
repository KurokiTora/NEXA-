import { QueryTypes } from 'sequelize';

import sequelize from '../config/database.js';
import { broadcastDataChanged } from './realtime.js';

/**
 * Class schedules are edited straight in the database (phpMyAdmin, SQL), so no
 * API route sees the change. This watcher fingerprints `class_schedules` every
 * few seconds and, when it differs, calls broadcastDataChanged(). The phone then
 * refetches /student/courses and re-plans its class reminders by itself.
 */

const INTERVAL_MS = Number(process.env.SCHEDULE_WATCH_MS) || 5000;

let lastFingerprint = null;

async function readFingerprint() {
    const [row] = await sequelize.query(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CRC32(CONCAT_WS('|',
                    id, class_id, day_of_week, room, start_time, end_time
                ))), 0) AS hash
           FROM class_schedules`,
        { type: QueryTypes.SELECT }
    );

    return `${row.total}:${row.hash}`;
}

export function startScheduleWatcher() {
    let running = false;

    const tick = async () => {
        if (running) return;
        running = true;

        try {
            const fingerprint = await readFingerprint();

            // The first read is only the baseline.
            if (lastFingerprint !== null && fingerprint !== lastFingerprint) {
                console.log('class_schedules changed -> notifying clients.');
                broadcastDataChanged();
            }
            lastFingerprint = fingerprint;
        } catch (error) {
            // Table not created yet: nothing to watch.
            if (error?.original?.code !== 'ER_NO_SUCH_TABLE') {
                console.error('Schedule watcher failed:', error.message);
            }
        } finally {
            running = false;
        }
    };

    tick();
    setInterval(tick, INTERVAL_MS).unref();
}
