import { Router } from 'express';
import jwt from 'jsonwebtoken';

import { User, Student } from '../models/index.js';

// Auth endpoints for the Flutter (student) app. Mounted at /auth, i.e. the
// paths the app calls:
//
//   POST /auth/login    { nim, password }   -> { accessToken, refreshToken }
//   POST /auth/refresh  { refreshToken }    -> { accessToken, refreshToken }
//
// The desktop (lecturer) login stays where it was: POST /api/auth/login.

const router = Router();

async function loadHasher() {
    // Other backend files import `bcrypt` while package.json lists
    // `bcryptjs`; use whichever one is installed.
    try {
        return (await import('bcrypt')).default;
    } catch {
        return (await import('bcryptjs')).default;
    }
}

function secrets() {
    const base = process.env.JWT_SECRET;
    if (!base) throw new Error('JWT_SECRET is not configured.');
    // The refresh token uses a derived secret on purpose: the shared
    // `authenticate` middleware verifies with JWT_SECRET, so a refresh token
    // can never be used as a bearer access token.
    return { access: base, refresh: `${base}:refresh` };
}

function issueTokens(user) {
    const { access, refresh } = secrets();
    const payload = { sub: String(user.id), role: user.role };

    return {
        accessToken: jwt.sign(payload, access, {
            expiresIn: process.env.ACCESS_TOKEN_TTL || '12h'
        }),
        refreshToken: jwt.sign(payload, refresh, {
            expiresIn: process.env.REFRESH_TOKEN_TTL || '30d'
        })
    };
}

function fail(res, status, message) {
    return res.status(status).json({ success: false, message });
}

// POST /auth/login
router.post('/login', async (req, res) => {
    try {
        const nim = String(req.body?.nim ?? '').trim();
        const password = String(req.body?.password ?? '');

        if (!nim || !password) {
            return fail(res, 400, 'NIM and password are required.');
        }

        const student = await Student.findOne({ where: { studentId: nim } });
        const user = student ? await User.findByPk(student.userId) : null;

        const bcrypt = await loadHasher();
        const valid =
            user !== null &&
            user.role === 'student' &&
            (await bcrypt.compare(password, user.passwordHash));

        if (!valid) {
            return fail(res, 401, 'Invalid NIM or password.');
        }

        return res.status(200).json(issueTokens(user));
    } catch (error) {
        console.error('Mobile login failed:', error);
        return fail(res, 500, 'An error occurred during login.');
    }
});

// POST /auth/refresh
router.post('/refresh', async (req, res) => {
    try {
        const token = req.body?.refreshToken;

        if (typeof token !== 'string' || token.length === 0) {
            return fail(res, 400, 'Refresh token is required.');
        }

        let decoded;
        try {
            decoded = jwt.verify(token, secrets().refresh);
        } catch (error) {
            if (error.message === 'JWT_SECRET is not configured.') throw error;
            return fail(res, 401, 'Invalid or expired refresh token.');
        }

        const user = await User.findByPk(decoded.sub);
        if (!user || user.role !== 'student') {
            return fail(res, 401, 'Invalid or expired refresh token.');
        }

        return res.status(200).json(issueTokens(user));
    } catch (error) {
        console.error('Mobile refresh failed:', error);
        return fail(res, 500, 'An error occurred while refreshing the session.');
    }
});

export default router;