import { Router } from 'express';

import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import {
    getStudentCourses,
    getStudentProfile
} from '../services/studentmobileservice.js';

// Data endpoints for the Flutter (student) app. Mounted at /student:
//
//   GET /student/me       -> { nim, name, sksSemester, sksTotal, ipSemester, ipCumulative }
//   GET /student/courses  -> [ { id, name, code, grade, ..., assessments, attendance, feedback, schedule } ]
//
// Both need a student access token (see mobileauthroutes.js).

const router = Router();

router.use(authenticate, authorize('student'));

function fail(res, status, message) {
    return res.status(status).json({ success: false, message });
}

router.get('/me', async (req, res) => {
    try {
        const profile = await getStudentProfile(req.user.id);
        if (!profile) return fail(res, 404, 'Student profile not found.');
        return res.status(200).json(profile);
    } catch (error) {
        console.error('GET /student/me failed:', error);
        return fail(res, 500, 'An error occurred while loading the profile.');
    }
});

router.get('/courses', async (req, res) => {
    try {
        const courses = await getStudentCourses(req.user.id);
        if (courses === null) return fail(res, 404, 'Student profile not found.');
        return res.status(200).json(courses);
    } catch (error) {
        console.error('GET /student/courses failed:', error);
        return fail(res, 500, 'An error occurred while loading the courses.');
    }
});

export default router;
