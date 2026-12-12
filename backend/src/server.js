import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import sequelize from './config/database.js';
import apiRoutes from './routes/index.js';
import mobileAuthRoutes from './routes/mobileauthroutes.js';
import mobileStudentRoutes from './routes/mobilestudentroutes.js';
import chatbotRoutes from './routes/chatbotRoutes.js';
import { getDataVersion } from './services/realtime.js';
import { attachRealtime } from './services/realtimeserver.js';
import { startScheduleWatcher } from './services/schedulewatcher.js';

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '100kb' }));

// Data version polled by the mobile and desktop apps (fallback for /ws)
const sendDataVersion = (req, res) => res.json({ version: getDataVersion() });
app.get('/meta/version', sendDataVersion);
app.get('/api/meta/version', sendDataVersion);

// API routes
app.use('/api', apiRoutes);

// Flutter (student) app: /auth/login, /auth/refresh, /student/me, /student/courses
app.use('/auth', mobileAuthRoutes);
app.use('/student', mobileStudentRoutes);

// Flutter (student) app chatbot: POST /chatbot/message (same router as /api/chatbot)
app.use('/chatbot', chatbotRoutes);

// Handle unknown routes
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'API endpoint not found.'
    });
});

// Connect to database, then start server
async function startServer() {
    try {
        await sequelize.authenticate();

        console.log('Database connection successful.');

        const server = app.listen(PORT, () => {
            console.log(`Backend server running at http://localhost:${PORT}`);
        });

        // WebSocket /ws + schedule change detection
        attachRealtime(server);
        startScheduleWatcher();
    } catch (error) {
        console.error('Unable to start backend:', error.message);
        process.exit(1);
    }
}

startServer();