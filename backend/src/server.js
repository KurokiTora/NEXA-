import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { WebSocketServer } from 'ws';
import { QueryTypes } from 'sequelize';

import sequelize from './config/database.js';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const JWT_SECRET = process.env.JWT_SECRET || 'nexa-local-dev-secret-change-me';
const ACCESS_TOKEN_TTL = process.env.ACCESS_TOKEN_TTL || '12h';
const REFRESH_TOKEN_TTL = process.env.REFRESH_TOKEN_TTL || '30d';

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
const GROQ_TIMEOUT_MS = 30000;

/// Assigned once the HTTP server (and its WebSocket server) is up. Write
/// endpoints call this so connected clients can refresh immediately.
let broadcastDataChanged = () => {};

app.use(cors({ origin: true }));
app.use(express.json({ limit: '1mb' }));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

const route = (handler) => (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);

const asNumber = (value, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const round2 = (value) => Math.round(asNumber(value) * 100) / 100;

const letterForScore = (score) => {
    if (score >= 85) return 'A';
    if (score >= 80) return 'A-';
    if (score >= 75) return 'B+';
    if (score >= 70) return 'B';
    if (score >= 65) return 'B-';
    if (score >= 60) return 'C+';
    if (score >= 55) return 'C';
    if (score >= 50) return 'D';
    return 'E';
};

const gradePointForScore = (score) => {
    if (score >= 85) return 4.0;
    if (score >= 80) return 3.7;
    if (score >= 75) return 3.3;
    if (score >= 70) return 3.0;
    if (score >= 65) return 2.7;
    if (score >= 60) return 2.3;
    if (score >= 55) return 2.0;
    if (score >= 50) return 1.0;
    return 0;
};

const average = (values, fallback = 0) => {
    if (!values.length) return fallback;
    return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
};

const signTokens = (user) => {
    const accessToken = jwt.sign(
        {
            sub: String(user.user_id),
            role: user.role,
            type: 'access'
        },
        JWT_SECRET,
        { expiresIn: ACCESS_TOKEN_TTL }
    );
    const refreshToken = jwt.sign(
        {
            sub: String(user.user_id),
            type: 'refresh'
        },
        JWT_SECRET,
        { expiresIn: REFRESH_TOKEN_TTL }
    );
    return { accessToken, refreshToken };
};

const findAccount = async (login) => {
    const rows = await sequelize.query(
        `SELECT u.id AS user_id, u.email, u.password_hash, u.role,
                s.id AS student_id, s.student_id AS nim, s.full_name
         FROM users u
         LEFT JOIN students s ON s.user_id = u.id
         WHERE u.email = :login OR s.student_id = :login
         LIMIT 1`,
        {
            replacements: { login: String(login).trim() },
            type: QueryTypes.SELECT
        }
    );
    return rows[0] ?? null;
};

const findStudentByUserId = async (userId) => {
    const rows = await sequelize.query(
        `SELECT s.id, s.user_id, s.student_id, s.full_name
         FROM students s
         WHERE s.user_id = :userId
         LIMIT 1`,
        {
            replacements: { userId },
            type: QueryTypes.SELECT
        }
    );
    return rows[0] ?? null;
};

// ---------------------------------------------------------------------------
// NEXA AI chatbot (Groq)
// ---------------------------------------------------------------------------

const CHATBOT_SYSTEM_PROMPT = `
Kamu adalah NEXA AI, asisten akademik resmi di aplikasi NEXA.

IDENTITAS DAN RUANG LINGKUP:
1. Bantu pengguna hanya untuk topik akademik (nilai, IPK, absensi, mata kuliah, tugas, feedback dosen, performa) dan cara memakai fitur NEXA.
2. Gunakan data akademik dari backend hanya untuk pengguna yang sedang login.
3. Jangan mengarang nilai, IPK, absensi, mata kuliah, tugas, atau data akademik lain.
4. Jangan mengungkapkan data milik pengguna lain dan jangan meminta password/token.
5. Tolak pertanyaan di luar topik akademik/NEXA dengan sopan dan singkat.

GAYA:
6. Gunakan bahasa Indonesia yang jelas dan profesional.
7. Jawab ringkas, maksimal tiga kalimat, dan langsung ke inti.
8. Jika data tidak tersedia, katakan belum bisa diakses. Jangan menebak.

Perintah yang tersedia di aplikasi:
- /feedback   : analisis feedback dosen dan tindak lanjutnya
- /attendance : analisis kehadiran dan saran perbaikan
- /studyplan  : saran belajar dan target nilai
- /performance: tren nilai dan mata kuliah yang perlu perhatian
`;

const CHATBOT_COMMAND_PROMPTS = {
    '/feedback':
        'Pengguna memilih perintah /feedback. Berikan analisis feedback dosen dari data akademik, lalu sarankan tindak lanjut yang konkret.',
    '/attendance':
        'Pengguna memilih perintah /attendance. Analisis persentase dan rekap kehadiran, lalu berikan saran agar kehadiran tetap aman.',
    '/studyplan':
        'Pengguna memilih perintah /studyplan. Berikan rencana belajar singkat dan target nilai yang realistis berdasarkan data akademik.',
    '/performance':
        'Pengguna memilih perintah /performance. Analisis tren nilai dan sebutkan mata kuliah yang perlu perhatian beserta alasannya.'
};

/// Read-only academic context for the signed-in student. Returns null for
/// accounts without a student profile (e.g. lecturers).
const buildAcademicContext = async (userId) => {
    const student = await findStudentByUserId(userId);
    if (!student) return null;

    const [courseRows, feedbackRows] = await Promise.all([
        sequelize.query(
            `SELECT c.course_code, c.course_name, c.credits,
                    e.status AS enrollment_status,
                    cr.final_score, cr.grade_point,
                    COUNT(ar.id) AS total_sessions,
                    SUM(CASE WHEN ar.status IN ('present', 'late') THEN 1 ELSE 0 END) AS present_count,
                    SUM(CASE WHEN ar.status = 'excused' THEN 1 ELSE 0 END) AS excused_count,
                    SUM(CASE WHEN ar.status = 'absent' THEN 1 ELSE 0 END) AS absent_count
             FROM enrollments e
             JOIN classes cl ON cl.id = e.class_id
             JOIN courses c ON c.id = cl.course_id
             LEFT JOIN (
                 SELECT enrollment_id, MAX(id) AS id
                 FROM course_results
                 GROUP BY enrollment_id
             ) latest ON latest.enrollment_id = e.id
             LEFT JOIN course_results cr ON cr.id = latest.id
             LEFT JOIN attendance_records ar ON ar.enrollment_id = e.id
             WHERE e.student_id = :studentId
             GROUP BY e.id, c.course_code, c.course_name, c.credits,
                      e.status, cr.final_score, cr.grade_point
             ORDER BY c.course_name
             LIMIT 30`,
            {
                replacements: { studentId: student.id },
                type: QueryTypes.SELECT
            }
        ),
        sequelize.query(
            `SELECT c.course_name, a.title, sc.feedback
             FROM assessment_scores sc
             JOIN assessments a ON a.id = sc.assessment_id
             JOIN enrollments e ON e.id = sc.enrollment_id
             JOIN classes cl ON cl.id = a.class_id
             JOIN courses c ON c.id = cl.course_id
             WHERE e.student_id = :studentId
               AND sc.feedback IS NOT NULL
               AND TRIM(sc.feedback) <> ''
             ORDER BY a.id
             LIMIT 30`,
            {
                replacements: { studentId: student.id },
                type: QueryTypes.SELECT
            }
        )
    ]);

    const courses = courseRows.map((row) => {
        const total = asNumber(row.total_sessions);
        const present = asNumber(row.present_count);
        const excused = asNumber(row.excused_count);
        const absent = asNumber(row.absent_count);
        const counted = present + excused;
        return {
            code: row.course_code,
            name: row.course_name,
            credits: asNumber(row.credits),
            status: row.enrollment_status,
            finalScore:
                row.final_score === null || row.final_score === undefined
                    ? null
                    : round2(row.final_score),
            gradePoint:
                row.grade_point === null || row.grade_point === undefined
                    ? null
                    : round2(row.grade_point),
            attendance: {
                totalSessions: total,
                present,
                excused,
                absent,
                percent: total ? Math.round((counted / total) * 100) : null
            }
        };
    });

    return {
        student: { nim: student.student_id, name: student.full_name },
        courses,
        feedback: feedbackRows.map((row) => ({
            course: row.course_name,
            title: row.title,
            feedback: row.feedback
        }))
    };
};

/// Read-only context for a lecturer: classes, average scores, and feedback.
const buildLecturerContext = async (userId) => {
    const lecturerRows = await sequelize.query(
        `SELECT l.id, l.lecturer_id, l.full_name
         FROM lecturers l
         WHERE l.user_id = :userId
         LIMIT 1`,
        {
            replacements: { userId },
            type: QueryTypes.SELECT
        }
    );
    const lecturer = lecturerRows[0];
    if (!lecturer) return null;

    const [classRows, feedbackRows] = await Promise.all([
        sequelize.query(
            `SELECT c.course_code, c.course_name, c.credits,
                    cl.class_code,
                    COUNT(DISTINCT e.student_id) AS students,
                    AVG(cr.final_score) AS avg_score
             FROM classes cl
             JOIN courses c ON c.id = cl.course_id
             LEFT JOIN enrollments e
               ON e.class_id = cl.id AND e.status = 'active'
             LEFT JOIN course_results cr
               ON cr.id = (
                   SELECT MAX(id) FROM course_results
                   WHERE enrollment_id = e.id
               )
             WHERE cl.lecturer_id = :lecturerId
             GROUP BY cl.id, c.course_code, c.course_name, c.credits, cl.class_code
             ORDER BY c.course_name
             LIMIT 30`,
            {
                replacements: { lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        ),
        sequelize.query(
            `SELECT s.full_name, s.student_id AS nim,
                    c.course_name, a.title, sc.feedback, sc.score
             FROM assessment_scores sc
             JOIN assessments a ON a.id = sc.assessment_id
             JOIN enrollments e ON e.id = sc.enrollment_id
             JOIN students s ON s.id = e.student_id
             JOIN classes cl ON cl.id = e.class_id
             JOIN courses c ON c.id = cl.course_id
             WHERE cl.lecturer_id = :lecturerId
               AND sc.feedback IS NOT NULL
               AND TRIM(sc.feedback) <> ''
             ORDER BY sc.updated_at DESC, sc.id DESC
             LIMIT 20`,
            {
                replacements: { lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        )
    ]);

    return {
        lecturer: {
            id: lecturer.lecturer_id,
            name: lecturer.full_name
        },
        classes: classRows.map((row) => ({
            code: row.course_code,
            name: row.course_name,
            classCode: row.class_code,
            credits: asNumber(row.credits),
            students: asNumber(row.students),
            averageScore: round2(row.avg_score)
        })),
        feedback: feedbackRows.map((row) => ({
            student: row.full_name,
            nim: row.nim,
            course: row.course_name,
            title: row.title,
            score: row.score === null ? null : round2(row.score),
            feedback: row.feedback
        }))
    };
};

const generateChatbotReply = async (message, context) => {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
        throw new HttpError(
            503,
            'GROQ_API_KEY belum diatur di backend/.env. Tambahkan API key Groq lalu restart backend.'
        );
    }

    const commandPrompt = CHATBOT_COMMAND_PROMPTS[message.toLowerCase()];
    const userContent = commandPrompt
        ? `${commandPrompt}\n\nPesan pengguna: ${message}`
        : message;
    const contextContent = context
        ? `DATA AKADEMIK PENGGUNA (JSON, hanya untuk pengguna ini):\n${JSON.stringify(context)}`
        : 'DATA AKADEMIK PENGGUNA: tidak tersedia untuk akun ini. Jangan menebak datanya.';

    let response;
    try {
        response = await fetch(GROQ_API_URL, {
            method: 'POST',
            signal: AbortSignal.timeout(GROQ_TIMEOUT_MS),
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: GROQ_MODEL,
                messages: [
                    { role: 'system', content: CHATBOT_SYSTEM_PROMPT },
                    { role: 'system', content: contextContent },
                    { role: 'user', content: userContent }
                ],
                max_tokens: 300,
                temperature: 0.2
            })
        });
    } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw new HttpError(504, 'NEXA AI melewati batas waktu. Coba lagi.');
        }
        throw new HttpError(502, 'Tidak dapat terhubung ke layanan NEXA AI.');
    }

    let result;
    try {
        result = await response.json();
    } catch {
        throw new HttpError(502, 'Respons NEXA AI tidak valid.');
    }

    if (!response.ok) {
        if (response.status === 429) {
            throw new HttpError(429, 'Layanan NEXA AI sedang mencapai batas permintaan.');
        }
        throw new HttpError(
            502,
            result.error?.message || 'Permintaan ke layanan NEXA AI gagal.'
        );
    }

    const reply = result.choices?.[0]?.message?.content?.trim();
    if (!reply) {
        throw new HttpError(502, 'NEXA AI tidak menghasilkan jawaban.');
    }
    return reply;
};

const authRequired = (req, res, next) => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Missing bearer token' });
    }

    try {
        const payload = jwt.verify(header.slice('Bearer '.length), JWT_SECRET);
        if (payload.type !== 'access') {
            throw new Error('Wrong token type');
        }
        req.auth = payload;
        next();
    } catch (_) {
        res.status(401).json({ error: 'Invalid or expired token' });
    }
};

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

app.post(
    '/auth/login',
    route(async (req, res) => {
        const login = req.body?.nim ?? req.body?.email;
        const password = req.body?.password;

        if (!login || !password) {
            throw new HttpError(400, 'nim and password are required');
        }

        const account = await findAccount(login);
        if (!account) throw new HttpError(401, 'Invalid credentials');

        const valid = await bcrypt.compare(String(password), account.password_hash);
        if (!valid) throw new HttpError(401, 'Invalid credentials');

        res.json(signTokens(account));
    })
);

app.post(
    '/auth/refresh',
    route(async (req, res) => {
        const refreshToken = req.body?.refreshToken;
        if (!refreshToken) throw new HttpError(400, 'refreshToken is required');

        let payload;
        try {
            payload = jwt.verify(refreshToken, JWT_SECRET);
        } catch (_) {
            throw new HttpError(401, 'Invalid or expired refresh token');
        }
        if (payload.type !== 'refresh') {
            throw new HttpError(401, 'Invalid refresh token');
        }

        const rows = await sequelize.query(
            'SELECT id AS user_id, email, role FROM users WHERE id = :id LIMIT 1',
            {
                replacements: { id: payload.sub },
                type: QueryTypes.SELECT
            }
        );
        const account = rows[0];
        if (!account) throw new HttpError(401, 'Account no longer exists');

        res.json(signTokens(account));
    })
);

// ---------------------------------------------------------------------------
// Student snapshot
// ---------------------------------------------------------------------------

app.get(
    '/student/me',
    authRequired,
    route(async (req, res) => {
        const student = await findStudentByUserId(req.auth.sub);
        if (!student) throw new HttpError(403, 'This account has no student profile');

        const activeSksRows = await sequelize.query(
            `SELECT COALESCE(SUM(c.credits), 0) AS total
             FROM enrollments e
             JOIN classes cl ON cl.id = e.class_id
             JOIN courses c ON c.id = cl.course_id
             WHERE e.student_id = :studentId AND e.status = 'active'`,
            {
                replacements: { studentId: student.id },
                type: QueryTypes.SELECT
            }
        );
        const totalSksRows = await sequelize.query(
            `SELECT COALESCE(SUM(c.credits), 0) AS total
             FROM enrollments e
             JOIN classes cl ON cl.id = e.class_id
             JOIN courses c ON c.id = cl.course_id
             WHERE e.student_id = :studentId
               AND e.status IN ('active', 'completed')`,
            {
                replacements: { studentId: student.id },
                type: QueryTypes.SELECT
            }
        );

        const gradeQuery = (statusClause) =>
            sequelize.query(
                `SELECT COALESCE(
                            SUM(cr.grade_point * c.credits) / NULLIF(SUM(c.credits), 0),
                            0
                        ) AS ip
                 FROM enrollments e
                 JOIN classes cl ON cl.id = e.class_id
                 JOIN courses c ON c.id = cl.course_id
                 JOIN (
                     SELECT enrollment_id, MAX(id) AS id
                     FROM course_results
                     GROUP BY enrollment_id
                 ) latest ON latest.enrollment_id = e.id
                 JOIN course_results cr ON cr.id = latest.id
                 WHERE e.student_id = :studentId AND ${statusClause}`,
                {
                    replacements: { studentId: student.id },
                    type: QueryTypes.SELECT
                }
            );

        const [semesterIp, cumulativeIp] = await Promise.all([
            gradeQuery("e.status = 'active'"),
            gradeQuery("e.status IN ('active', 'completed')")
        ]);

        res.json({
            nim: student.student_id,
            name: student.full_name,
            sksSemester: asNumber(activeSksRows[0]?.total),
            sksTotal: asNumber(totalSksRows[0]?.total),
            ipSemester: round2(semesterIp[0]?.ip),
            ipCumulative: round2(cumulativeIp[0]?.ip)
        });
    })
);

app.get(
    '/student/courses',
    authRequired,
    route(async (req, res) => {
        const student = await findStudentByUserId(req.auth.sub);
        if (!student) throw new HttpError(403, 'This account has no student profile');

        const enrollments = await sequelize.query(
            `SELECT e.id AS enrollment_id, cl.id AS class_id,
                    c.id AS course_id, c.course_code, c.course_name, c.credits
             FROM enrollments e
             JOIN classes cl ON cl.id = e.class_id
             JOIN courses c ON c.id = cl.course_id
             WHERE e.student_id = :studentId
             ORDER BY c.course_name`,
            {
                replacements: { studentId: student.id },
                type: QueryTypes.SELECT
            }
        );

        const courses = await Promise.all(
            enrollments.map(async (enrollment) => {
                const [assessments, attendanceRows, resultRows] = await Promise.all([
                    sequelize.query(
                        `SELECT a.id, a.title, a.type, a.max_score, a.due_at,
                                sc.score, sc.feedback, sub.submitted_at
                         FROM assessments a
                         LEFT JOIN assessment_scores sc
                           ON sc.assessment_id = a.id
                          AND sc.enrollment_id = :enrollmentId
                         LEFT JOIN assignments asg ON asg.assessment_id = a.id
                         LEFT JOIN submissions sub
                           ON sub.assignment_id = asg.id
                          AND sub.enrollment_id = :enrollmentId
                         WHERE a.class_id = :classId
                         ORDER BY a.due_at IS NULL, a.due_at, a.id`,
                        {
                            replacements: {
                                enrollmentId: enrollment.enrollment_id,
                                classId: enrollment.class_id
                            },
                            type: QueryTypes.SELECT
                        }
                    ),
                    sequelize.query(
                        `SELECT ar.status, sess.session_date
                         FROM attendance_records ar
                         JOIN attendance_sessions sess
                           ON sess.id = ar.attendance_session_id
                         WHERE ar.enrollment_id = :enrollmentId
                         ORDER BY sess.session_date, sess.id`,
                        {
                            replacements: { enrollmentId: enrollment.enrollment_id },
                            type: QueryTypes.SELECT
                        }
                    ),
                    sequelize.query(
                        `SELECT final_score, grade_point
                         FROM course_results
                         WHERE enrollment_id = :enrollmentId
                         ORDER BY id DESC
                         LIMIT 1`,
                        {
                            replacements: { enrollmentId: enrollment.enrollment_id },
                            type: QueryTypes.SELECT
                        }
                    )
                ]);

                const mappedAssessments = assessments.map((assessment) => {
                    const maxScore = asNumber(assessment.max_score, 100) || 100;
                    const hasScore = assessment.score !== null && assessment.score !== undefined;
                    const percentage = hasScore
                        ? Math.min(
                              100,
                              Math.max(0, Math.round((asNumber(assessment.score) / maxScore) * 100))
                          )
                        : null;

                    let status = 'missing';
                    if (hasScore) {
                        status = 'onTime';
                        if (assessment.submitted_at && assessment.due_at) {
                            status =
                                new Date(assessment.submitted_at) >
                                new Date(assessment.due_at)
                                    ? 'late'
                                    : 'onTime';
                        }
                    }

                    return {
                        title: assessment.title,
                        status,
                        score: percentage,
                        feedback: assessment.feedback || null,
                        isUts: /(^|\b)UTS\b/i.test(assessment.title),
                        isUas: /(^|\b)UAS\b/i.test(assessment.title)
                    };
                });

                const percentages = mappedAssessments
                    .map((assessment) => assessment.score)
                    .filter((score) => score !== null);
                const taskScores = mappedAssessments
                    .filter((assessment) => !assessment.isUts && !assessment.isUas)
                    .map((assessment) => assessment.score)
                    .filter((score) => score !== null);
                const utsScores = mappedAssessments
                    .filter((assessment) => assessment.isUts)
                    .map((assessment) => assessment.score)
                    .filter((score) => score !== null);
                const uasScores = mappedAssessments
                    .filter((assessment) => assessment.isUas)
                    .map((assessment) => assessment.score)
                    .filter((score) => score !== null);

                const result = resultRows[0];
                const fallbackScore = average(percentages);
                const finalScore =
                    result?.final_score !== undefined && result?.final_score !== null
                        ? asNumber(result.final_score)
                        : fallbackScore;
                const grade = Math.round(finalScore);

                let attend = 0;
                let permit = 0;
                let sick = 0;
                let alpha = 0;
                const mappedAttendance = attendanceRows.map((row, index) => {
                    let status = 'attend';
                    if (row.status === 'absent') status = 'alpha';
                    else if (row.status === 'excused' || row.status === 'permit') status = 'permit';
                    else if (row.status === 'sick') status = 'sick';
                    else if (row.status === 'late') status = 'attend';

                    if (status === 'attend') attend += 1;
                    else if (status === 'permit') permit += 1;
                    else if (status === 'sick') sick += 1;
                    else alpha += 1;

                    return {
                        title: `Class Meeting ${index + 1}`,
                        status
                    };
                });

                const totalSessions = mappedAttendance.length;
                const attendPercent = totalSessions
                    ? Math.round(((attend + permit + sick) / totalSessions) * 100)
                    : 0;

                return {
                    id: asNumber(enrollment.course_id),
                    name: enrollment.course_name,
                    code: enrollment.course_code,
                    colorIndex: (asNumber(enrollment.course_id) - 1) % 6,
                    grade,
                    letter: letterForScore(grade),
                    taskScore: average(taskScores, grade),
                    attendScore: attendPercent,
                    utsScore: average(utsScores, grade),
                    uasScore: average(uasScores, grade),
                    attendPercent,
                    attendCount: attend,
                    permitCount: permit,
                    sickCount: sick,
                    alphaCount: alpha,
                    assessments: mappedAssessments.map(({ title, status, score }) => ({
                        title,
                        status,
                        score
                    })),
                    attendance: mappedAttendance,
                    feedback: mappedAssessments
                        .filter((assessment) => assessment.feedback)
                        .map((assessment) => ({
                            title: `Feedback ${assessment.title}`,
                            body: assessment.feedback
                        })),
                    // The current schema has no weekly timetable/room table.
                    // Keep the contract stable so reminders simply skip these.
                    schedule: []
                };
            })
        );

        res.json(courses);
    })
);

// ---------------------------------------------------------------------------
// Chatbot
// ---------------------------------------------------------------------------

const chatbotMessageHandler = route(async (req, res) => {
    const raw = req.body?.message;
    if (typeof raw !== 'string' || !raw.trim()) {
        throw new HttpError(400, 'message is required');
    }

    const message = raw.trim();
    if (message.length > 2000) {
        throw new HttpError(400, 'message maksimal 2000 karakter');
    }

    const context =
        (await buildAcademicContext(req.auth.sub)) ??
        (await buildLecturerContext(req.auth.sub));
    const reply = await generateChatbotReply(message, context);

    // `reply` is what the current mobile app reads. `data.reply` keeps older
    // clients (the fawwaz-work contract) working too.
    res.json({
        success: true,
        reply,
        data: { role: 'assistant', reply }
    });
});

app.post('/chatbot/message', authRequired, chatbotMessageHandler);
// Alias for clients built against the fawwaz-work backend.
app.post('/api/chatbot/message', authRequired, chatbotMessageHandler);

// ---------------------------------------------------------------------------
// Lecturer write API - used by the desktop app to edit student data.
// Requires a lecturer/admin account; students still only read via /student/*.
// ---------------------------------------------------------------------------

const lecturerRequired = (req, res, next) => {
    authRequired(req, res, () => {
        const role = req.auth?.role;
        if (role !== 'lecturer' && role !== 'admin') {
            return res.status(403).json({ error: 'Lecturer access required' });
        }
        next();
    });
};


app.patch(
    '/lecturer/api/students/:id',
    lecturerRequired,
    route(async (req, res) => {
        const studentId = asNumber(req.params.id);
        const name = String(req.body?.name ?? '').trim();
        if (!studentId) throw new HttpError(400, 'Invalid student id');
        if (!name) throw new HttpError(400, 'name is required');
        if (name.length > 150) throw new HttpError(400, 'name is too long');

        const existing = await sequelize.query(
            `SELECT id FROM students WHERE id = :studentId LIMIT 1`,
            {
                replacements: { studentId },
                type: QueryTypes.SELECT
            }
        );
        if (!existing[0]) throw new HttpError(404, 'Student not found');

        await sequelize.query(
            `UPDATE students SET full_name = :name WHERE id = :studentId`,
            {
                replacements: { name, studentId },
                type: QueryTypes.UPDATE
            }
        );

        broadcastDataChanged('student');
        res.json({ id: studentId, name });
    })
);

app.patch(
    '/lecturer/api/course-results/:id',
    lecturerRequired,
    route(async (req, res) => {
        const resultId = asNumber(req.params.id);
        const finalScore = Number(req.body?.finalScore);
        if (!resultId) throw new HttpError(400, 'Invalid course result id');
        if (!Number.isFinite(finalScore) || finalScore < 0 || finalScore > 100) {
            throw new HttpError(400, 'finalScore must be between 0 and 100');
        }

        const existing = await sequelize.query(
            `SELECT id FROM course_results WHERE id = :resultId LIMIT 1`,
            {
                replacements: { resultId },
                type: QueryTypes.SELECT
            }
        );
        if (!existing[0]) throw new HttpError(404, 'Course result not found');

        const gradePoint = gradePointForScore(finalScore);
        await sequelize.query(
            `UPDATE course_results
             SET final_score = :finalScore,
                 grade_point = :gradePoint,
                 calculated_at = NOW()
             WHERE id = :resultId`,
            {
                replacements: { finalScore, gradePoint, resultId },
                type: QueryTypes.UPDATE
            }
        );

        broadcastDataChanged('grade');
        res.json({
            id: resultId,
            finalScore,
            gradePoint,
            letter: letterForScore(finalScore)
        });
    })
);

// Edit one assessment score/feedback for one student enrollment.
// Creates the assessment_scores row when the student had no score yet.
app.patch(
    '/lecturer/api/assessments/:assessmentId/enrollments/:enrollmentId',
    lecturerRequired,
    route(async (req, res) => {
        const assessmentId = asNumber(req.params.assessmentId);
        const enrollmentId = asNumber(req.params.enrollmentId);
        if (!assessmentId || !enrollmentId) {
            throw new HttpError(400, 'Invalid assessment or enrollment id');
        }

        const assessments = await sequelize.query(
            `SELECT id, class_id, max_score FROM assessments WHERE id = :assessmentId LIMIT 1`,
            {
                replacements: { assessmentId },
                type: QueryTypes.SELECT
            }
        );
        const assessment = assessments[0];
        if (!assessment) throw new HttpError(404, 'Assessment not found');

        const enrollments = await sequelize.query(
            `SELECT id FROM enrollments
             WHERE id = :enrollmentId AND class_id = :classId
             LIMIT 1`,
            {
                replacements: { enrollmentId, classId: assessment.class_id },
                type: QueryTypes.SELECT
            }
        );
        if (!enrollments[0]) {
            throw new HttpError(404, 'Enrollment not found for this assessment');
        }

        const hasScore = req.body?.score !== undefined && req.body?.score !== null;
        const hasFeedback =
            req.body?.feedback !== undefined && req.body?.feedback !== null;

        const existing = await sequelize.query(
            `SELECT id, score, feedback FROM assessment_scores
             WHERE assessment_id = :assessmentId AND enrollment_id = :enrollmentId
             ORDER BY id DESC LIMIT 1`,
            {
                replacements: { assessmentId, enrollmentId },
                type: QueryTypes.SELECT
            }
        );

        const maxScore = asNumber(assessment.max_score, 100) || 100;
        let score = existing[0] ? asNumber(existing[0].score) : null;
        if (hasScore) {
            score = Number(req.body.score);
            if (!Number.isFinite(score) || score < 0 || score > maxScore) {
                throw new HttpError(400, `score must be between 0 and ${maxScore}`);
            }
        }
        if (score === null) score = 0;

        const feedback = hasFeedback
            ? String(req.body.feedback).trim() || null
            : existing[0]?.feedback ?? null;

        if (existing[0]) {
            await sequelize.query(
                `UPDATE assessment_scores
                 SET score = :score, feedback = :feedback,
                     graded_at = NOW(), updated_at = NOW()
                 WHERE id = :id`,
                {
                    replacements: { score, feedback, id: existing[0].id },
                    type: QueryTypes.UPDATE
                }
            );
        } else {
            await sequelize.query(
                `INSERT INTO assessment_scores
                     (assessment_id, enrollment_id, score, feedback, graded_at, updated_at)
                 VALUES (:assessmentId, :enrollmentId, :score, :feedback, NOW(), NOW())`,
                {
                    replacements: { assessmentId, enrollmentId, score, feedback },
                    type: QueryTypes.INSERT
                }
            );
        }

        broadcastDataChanged('assessment');
        res.json({ assessmentId, enrollmentId, score, feedback });
    })
);

// ---------------------------------------------------------------------------
// Lecturer desktop - read endpoints for the React app in desktop/.
// Write endpoints for the same app are defined above.
// ---------------------------------------------------------------------------

const findLecturer = async (userId) => {
    const rows = await sequelize.query(
        `SELECT l.id, l.lecturer_id, l.full_name, u.email
         FROM lecturers l
         JOIN users u ON u.id = l.user_id
         WHERE l.user_id = :userId
         LIMIT 1`,
        {
            replacements: { userId },
            type: QueryTypes.SELECT
        }
    );
    return rows[0] ?? null;
};

const lecturerClasses = async (lecturerId) =>
    sequelize.query(
        `SELECT cl.id, cl.class_code AS code, c.course_code,
                c.course_name AS name, c.credits,
                COUNT(DISTINCT e.student_id) AS students
         FROM classes cl
         JOIN courses c ON c.id = cl.course_id
         LEFT JOIN enrollments e
           ON e.class_id = cl.id AND e.status = 'active'
         WHERE cl.lecturer_id = :lecturerId
         GROUP BY cl.id, cl.class_code, c.course_code,
                  c.course_name, c.credits
         ORDER BY c.course_name`,
        {
            replacements: { lecturerId },
            type: QueryTypes.SELECT
        }
    );

app.get(
    '/lecturer/me',
    lecturerRequired,
    route(async (req, res) => {
        const lecturer = await findLecturer(req.auth.sub);
        if (!lecturer) throw new HttpError(403, 'This account has no lecturer profile');
        res.json({
            id: lecturer.id,
            lecturerId: lecturer.lecturer_id,
            name: lecturer.full_name,
            email: lecturer.email
        });
    })
);

app.get(
    '/lecturer/dashboard',
    lecturerRequired,
    route(async (req, res) => {
        const lecturer = await findLecturer(req.auth.sub);
        if (!lecturer) throw new HttpError(403, 'This account has no lecturer profile');

        const [counts] = await sequelize.query(
            `SELECT COUNT(DISTINCT cl.id) AS classes,
                    COUNT(DISTINCT e.student_id) AS students
             FROM classes cl
             LEFT JOIN enrollments e
               ON e.class_id = cl.id AND e.status = 'active'
             WHERE cl.lecturer_id = :lecturerId`,
            {
                replacements: { lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        );

        const [gradeRow] = await sequelize.query(
            `SELECT AVG(cr.final_score) AS avg
             FROM course_results cr
             JOIN enrollments e ON e.id = cr.enrollment_id
             JOIN classes cl ON cl.id = e.class_id
             WHERE cl.lecturer_id = :lecturerId
               AND e.status = 'active'
               AND cr.id = (
                   SELECT MAX(id) FROM course_results
                   WHERE enrollment_id = e.id
               )`,
            {
                replacements: { lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        );

        const [attendanceRow] = await sequelize.query(
            `SELECT
                 SUM(CASE WHEN ar.status <> 'absent' THEN 1 ELSE 0 END) AS present,
                 COUNT(*) AS total
             FROM attendance_records ar
             JOIN enrollments e ON e.id = ar.enrollment_id
             JOIN classes cl ON cl.id = e.class_id
             WHERE cl.lecturer_id = :lecturerId`,
            {
                replacements: { lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        );

        const total = asNumber(attendanceRow?.total);
        const present = asNumber(attendanceRow?.present);
        const classes = await lecturerClasses(lecturer.id);

        res.json({
            lecturer: {
                id: lecturer.id,
                lecturerId: lecturer.lecturer_id,
                name: lecturer.full_name,
                email: lecturer.email
            },
            stats: {
                classCount: asNumber(counts?.classes),
                studentCount: asNumber(counts?.students),
                averageGrade: round2(gradeRow?.avg),
                attendancePercent: total ? Math.round((present / total) * 100) : 0
            },
            classes: classes.map((row) => ({
                id: row.id,
                code: row.code,
                courseCode: row.course_code,
                name: row.name,
                credits: asNumber(row.credits),
                students: asNumber(row.students)
            }))
        });
    })
);

app.get(
    '/lecturer/classes',
    lecturerRequired,
    route(async (req, res) => {
        const lecturer = await findLecturer(req.auth.sub);
        if (!lecturer) throw new HttpError(403, 'This account has no lecturer profile');

        const rows = await lecturerClasses(lecturer.id);
        res.json(
            rows.map((row) => ({
                id: row.id,
                code: row.code,
                courseCode: row.course_code,
                name: row.name,
                credits: asNumber(row.credits),
                students: asNumber(row.students)
            }))
        );
    })
);

app.get(
    '/lecturer/classes/:id',
    lecturerRequired,
    route(async (req, res) => {
        const lecturer = await findLecturer(req.auth.sub);
        if (!lecturer) throw new HttpError(403, 'This account has no lecturer profile');

        const classId = asNumber(req.params.id);
        if (!classId) throw new HttpError(400, 'Invalid class id');

        const rows = await sequelize.query(
            `SELECT cl.id, cl.class_code AS code, c.course_code,
                    c.course_name AS name, c.credits
             FROM classes cl
             JOIN courses c ON c.id = cl.course_id
             WHERE cl.id = :classId AND cl.lecturer_id = :lecturerId
             LIMIT 1`,
            {
                replacements: { classId, lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        );
        const course = rows[0];
        if (!course) throw new HttpError(404, 'Class not found');

        const students = await sequelize.query(
            `SELECT s.id, s.student_id AS nim, s.full_name AS name,
                    e.id AS enrollment_id,
                    cr.final_score, cr.grade_point
             FROM enrollments e
             JOIN students s ON s.id = e.student_id
             LEFT JOIN course_results cr
               ON cr.id = (
                   SELECT MAX(id) FROM course_results
                   WHERE enrollment_id = e.id
               )
             WHERE e.class_id = :classId AND e.status = 'active'
             ORDER BY s.full_name, s.id`,
            {
                replacements: { classId },
                type: QueryTypes.SELECT
            }
        );

        res.json({
            class: {
                id: course.id,
                code: course.code,
                courseCode: course.course_code,
                name: course.name,
                credits: asNumber(course.credits)
            },
            students: students.map((student) => {
                const finalScore =
                    student.final_score === null
                        ? null
                        : asNumber(student.final_score);
                return {
                    id: student.id,
                    nim: student.nim,
                    name: student.name,
                    enrollmentId: student.enrollment_id,
                    finalScore,
                    gradePoint:
                        student.grade_point === null
                            ? null
                            : asNumber(student.grade_point),
                    letter:
                        finalScore === null
                            ? null
                            : letterForScore(Math.round(finalScore))
                };
            })
        });
    })
);

app.get(
    '/lecturer/classes/:classId/students/:studentId',
    lecturerRequired,
    route(async (req, res) => {
        const lecturer = await findLecturer(req.auth.sub);
        if (!lecturer) throw new HttpError(403, 'This account has no lecturer profile');

        const classId = asNumber(req.params.classId);
        const studentId = asNumber(req.params.studentId);
        if (!classId || !studentId) {
            throw new HttpError(400, 'Invalid class or student id');
        }

        const classRows = await sequelize.query(
            `SELECT cl.id, cl.class_code AS code, c.course_code,
                    c.course_name AS name, c.credits
             FROM classes cl
             JOIN courses c ON c.id = cl.course_id
             WHERE cl.id = :classId AND cl.lecturer_id = :lecturerId
             LIMIT 1`,
            {
                replacements: { classId, lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        );
        const course = classRows[0];
        if (!course) throw new HttpError(404, 'Class not found');

        const studentRows = await sequelize.query(
            `SELECT s.id, s.student_id AS nim, s.full_name AS name,
                    e.id AS enrollment_id
             FROM enrollments e
             JOIN students s ON s.id = e.student_id
             WHERE e.class_id = :classId
               AND e.student_id = :studentId
               AND e.status = 'active'
             LIMIT 1`,
            {
                replacements: { classId, studentId },
                type: QueryTypes.SELECT
            }
        );
        const student = studentRows[0];
        if (!student) throw new HttpError(404, 'Student is not enrolled in this class');

        const [assessments, resultRows] = await Promise.all([
            sequelize.query(
                `SELECT a.id AS assessment_id, a.title, a.type, a.max_score,
                        a.due_at, sc.id AS assessment_score_id, sc.score,
                        sc.feedback, sub.submitted_at
                 FROM assessments a
                 LEFT JOIN assessment_scores sc
                   ON sc.assessment_id = a.id
                  AND sc.enrollment_id = :enrollmentId
                 LEFT JOIN assignments asg ON asg.assessment_id = a.id
                 LEFT JOIN submissions sub
                   ON sub.assignment_id = asg.id
                  AND sub.enrollment_id = :enrollmentId
                 WHERE a.class_id = :classId
                 ORDER BY a.due_at IS NULL, a.due_at, a.id`,
                {
                    replacements: {
                        enrollmentId: student.enrollment_id,
                        classId
                    },
                    type: QueryTypes.SELECT
                }
            ),
            sequelize.query(
                `SELECT id, final_score, grade_point
                 FROM course_results
                 WHERE enrollment_id = :enrollmentId
                 ORDER BY id DESC
                 LIMIT 1`,
                {
                    replacements: { enrollmentId: student.enrollment_id },
                    type: QueryTypes.SELECT
                }
            )
        ]);

        const result = resultRows[0] ?? null;
        res.json({
            class: {
                id: course.id,
                code: course.code,
                courseCode: course.course_code,
                name: course.name,
                credits: asNumber(course.credits)
            },
            student: {
                id: student.id,
                nim: student.nim,
                name: student.name,
                enrollmentId: student.enrollment_id
            },
            courseResult: result
                ? {
                      id: result.id,
                      finalScore: asNumber(result.final_score),
                      gradePoint: asNumber(result.grade_point),
                      letter: letterForScore(Math.round(asNumber(result.final_score)))
                  }
                : null,
            assessments: assessments.map((assessment) => ({
                assessmentId: assessment.assessment_id,
                assessmentScoreId: assessment.assessment_score_id,
                title: assessment.title,
                type: assessment.type,
                maxScore: asNumber(assessment.max_score, 100),
                score:
                    assessment.score === null
                        ? null
                        : asNumber(assessment.score),
                feedback: assessment.feedback || null,
                submittedAt: assessment.submitted_at,
                dueAt: assessment.due_at
            }))
        });
    })
);

app.get(
    '/lecturer/feedback',
    lecturerRequired,
    route(async (req, res) => {
        const lecturer = await findLecturer(req.auth.sub);
        if (!lecturer) throw new HttpError(403, 'This account has no lecturer profile');

        const rows = await sequelize.query(
            `SELECT sc.id, sc.feedback, sc.score, sc.updated_at,
                    a.id AS assessment_id, a.title AS assessment_title,
                    a.max_score, c.course_name, c.course_code,
                    cl.id AS class_id, s.id AS student_id,
                    s.student_id AS nim, s.full_name AS name,
                    e.id AS enrollment_id
             FROM assessment_scores sc
             JOIN assessments a ON a.id = sc.assessment_id
             JOIN enrollments e ON e.id = sc.enrollment_id
             JOIN students s ON s.id = e.student_id
             JOIN classes cl ON cl.id = e.class_id
             JOIN courses c ON c.id = cl.course_id
             WHERE cl.lecturer_id = :lecturerId
               AND sc.feedback IS NOT NULL
               AND TRIM(sc.feedback) <> ''
             ORDER BY sc.updated_at DESC, sc.id DESC`,
            {
                replacements: { lecturerId: lecturer.id },
                type: QueryTypes.SELECT
            }
        );

        res.json(
            rows.map((row) => ({
                id: row.id,
                feedback: row.feedback,
                score: row.score === null ? null : asNumber(row.score),
                maxScore: asNumber(row.max_score, 100),
                assessmentId: row.assessment_id,
                assessmentTitle: row.assessment_title,
                courseName: row.course_name,
                courseCode: row.course_code,
                classId: row.class_id,
                studentId: row.student_id,
                nim: row.nim,
                studentName: row.name,
                enrollmentId: row.enrollment_id,
                updatedAt: row.updated_at
            }))
        );
    })
);

// ---------------------------------------------------------------------------
// Health + errors
// ---------------------------------------------------------------------------

app.get(
    '/health',
    route(async (_req, res) => {
        await sequelize.query('SELECT 1');
        res.json({ ok: true, database: process.env.DB_NAME || 'lecturer_assistant' });
    })
);

app.get('/', (_req, res) => {
    res.json({
        name: 'NEXA API',
        endpoints: [
            'POST /auth/login',
            'POST /auth/refresh',
            'GET /student/me',
            'GET /student/courses',
            'POST /chatbot/message',
            'POST /api/chatbot/message',
            'GET /lecturer/dashboard',
            'GET /lecturer/classes',
            'GET /lecturer/feedback',
            'GET /health'
        ]
    });
});

app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
});

app.use((error, _req, res, _next) => {
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    res.status(status).json({
        // HttpError messages are written for the client; unexpected 5xx
        // errors must not leak stack traces or SQL details.
        error:
            error instanceof HttpError
                ? error.message
                : status >= 500
                  ? 'Internal server error'
                  : error.message
    });
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

const start = async () => {
    await sequelize.authenticate();

    const server = app.listen(PORT, HOST, () => {
        console.log(`NEXA API listening on http://localhost:${PORT}`);
        console.log(`Android emulator: http://10.0.2.2:${PORT}`);
        console.log(`Realtime: ws://localhost:${PORT}/ws`);
        console.log(`Database: ${process.env.DB_NAME || 'lecturer_assistant'} @ ${process.env.DB_HOST || '127.0.0.1'}`);
    });

    const wss = new WebSocketServer({ server, path: '/ws' });

    broadcastDataChanged = (scope = 'all') => {
        const payload = JSON.stringify({
            type: 'data-changed',
            scope,
            at: Date.now()
        });
        for (const client of wss.clients) {
            if (client.readyState === 1) {
                client.send(payload);
            }
        }
    };

    wss.on('connection', (socket) => {
        socket.send(JSON.stringify({ type: 'connected', at: Date.now() }));
        socket.on('error', () => {
            // A broken client must not crash the API.
        });
    });

    const heartbeat = setInterval(() => {
        for (const client of wss.clients) {
            if (client.readyState === 1) client.ping();
        }
    }, 30000);
    wss.on('close', () => clearInterval(heartbeat));
};

start().catch((error) => {
    console.error('Unable to start NEXA API:');
    console.error(error.message);
    process.exitCode = 1;
});
