import { Router } from 'express';

import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';

import { findLecturerByUserId } from '../services/lecturerservice.js';

import {
    getLecturerGrading,
    previewLecturerGrading,
    saveLecturerGrading
} from '../services/gradingconfigservice.js';

import {
    getStudentFeedback,
    addStudentFeedback,
    validateFeedback
} from '../services/feedbackservice.js';

import { broadcastDataChanged } from '../services/realtime.js';

const router = Router();

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function ok(res, data, message = 'OK', status = 200) {
    return res.status(status).json({ success: true, message, data });
}

function fail(res, status, message) {
    return res.status(status).json({ success: false, message, data: null });
}

function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

// Wraps an async handler so every error becomes a clean 500 response
function handle(fn) {
    return async (req, res) => {
        try {
            await fn(req, res);
        } catch (error) {
            console.error('Lecturer class route error:', error);
            fail(res, 500, 'Unable to process the request.');
        }
    };
}

/* ------------------------------------------------------------------ */
/* Access control: lecturer-only                                       */
/* ------------------------------------------------------------------ */

router.use(authenticate, authorize('lecturer'));

// lecturerroutes.js may already have resolved the lecturer; reuse it
router.use(async (req, res, next) => {
    try {
        if (!req.lecturer) {
            req.lecturer = await findLecturerByUserId(req.user.id);
        }

        if (!req.lecturer) {
            return fail(res, 403, 'Lecturer profile not found.');
        }

        next();
    } catch (error) {
        console.error('Lecturer lookup error:', error);
        fail(res, 500, 'Unable to process the request.');
    }
});

/* ------------------------------------------------------------------ */
/* Grading settings: ONE setting for all classes of the lecturer       */
/* ------------------------------------------------------------------ */

// GET /api/lecturer/grading
router.get(
    '/grading',
    handle(async (req, res) => {
        ok(res, await getLecturerGrading(req.lecturer.id));
    })
);

// POST /api/lecturer/grading/preview  (saves nothing)
router.post(
    '/grading/preview',
    handle(async (req, res) => {
        const result = await previewLecturerGrading(req.lecturer.id, req.body);

        if (result.error) return fail(res, 400, result.error);

        ok(res, result);
    })
);

// PUT /api/lecturer/grading  (applies to every class of the lecturer)
router.put(
    '/grading',
    handle(async (req, res) => {
        const result = await saveLecturerGrading(req.lecturer, req.body);

        if (result.error) return fail(res, 400, result.error);

        broadcastDataChanged();

        ok(
            res,
            result,
            result.newVersions > 0
                ? 'Grading settings saved.'
                : 'Settings unchanged. Results recalculated.'
        );
    })
);

/* ------------------------------------------------------------------ */
/* Feedback from the lecturer to one student                           */
/* ------------------------------------------------------------------ */

// GET /api/lecturer/classes/:classId/students/:studentId/feedback
router.get(
    '/classes/:classId/students/:studentId/feedback',
    handle(async (req, res) => {
        const classId = parseId(req.params.classId);
        const studentId = parseId(req.params.studentId);

        if (!classId || !studentId) {
            return fail(res, 400, 'Invalid class or student id.');
        }

        const data = await getStudentFeedback(
            req.lecturer.id,
            classId,
            studentId
        );

        if (!data) return fail(res, 404, 'Student not found in this class.');

        ok(res, data);
    })
);

// POST /api/lecturer/classes/:classId/students/:studentId/feedback
router.post(
    '/classes/:classId/students/:studentId/feedback',
    handle(async (req, res) => {
        const classId = parseId(req.params.classId);
        const studentId = parseId(req.params.studentId);

        if (!classId || !studentId) {
            return fail(res, 400, 'Invalid class or student id.');
        }

        const { title, body, error } = validateFeedback(req.body);

        if (error) return fail(res, 400, error);

        const entry = await addStudentFeedback(
            req.lecturer.id,
            classId,
            studentId,
            { title, body }
        );

        if (!entry) return fail(res, 404, 'Student not found in this class.');

        broadcastDataChanged();

        ok(res, entry, 'Feedback saved.', 201);
    })
);

export default router;