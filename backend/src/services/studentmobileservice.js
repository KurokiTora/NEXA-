import { QueryTypes } from 'sequelize';

import sequelize from '../config/database.js';
import { Student } from '../models/index.js';
import { letterFor } from './gradingcalc.js';

/**
 * Read-only data for the Flutter (student) app.
 *
 *   getStudentProfile(userId) -> GET /student/me
 *   getStudentCourses(userId) -> GET /student/courses
 *
 * Everything is derived from the tables the lecturer app already fills in,
 * and the scores use the same rules as the lecturer side (gradingcalc.js):
 * final score and grade point come from the latest `course_results` row of
 * each enrollment; attendance counts present/late/excused as attended and a
 * session without a record as absent.
 */

const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
];

const MIDTERM_PATTERN = /mid|uts|tengah/i;
const FINAL_PATTERN = /final|uas|akhir/i;

function round(value, digits = 2) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}

function percent(score, maxScore) {
    const max = Number(maxScore);
    if (!Number.isFinite(max) || max <= 0) return 0;
    return (Number(score) / max) * 100;
}

function formatDate(value) {
    // DATE columns arrive as a string or a Date depending on the driver
    // settings; read the calendar parts without any timezone shift.
    let year;
    let month;
    let day;

    if (typeof value === 'string') {
        [year, month, day] = value.slice(0, 10).split('-').map(Number);
    } else if (value instanceof Date) {
        year = value.getFullYear();
        month = value.getMonth() + 1;
        day = value.getDate();
    } else {
        return '';
    }

    return `${day} ${MONTHS[month - 1] ?? ''} ${year}`;
}

function groupBy(rows, key) {
    const map = new Map();
    for (const row of rows) {
        const id = Number(row[key]);
        if (!map.has(id)) map.set(id, []);
        map.get(id).push(row);
    }
    return map;
}

async function findStudent(userId) {
    return Student.findOne({ where: { userId } });
}

/** Active/completed enrollments of the student with class, course, period. */
async function loadEnrollments(studentRowId) {
    const rows = await sequelize.query(
        `SELECT e.id            AS enrollmentId,
                e.class_id      AS classId,
                co.course_code  AS code,
                co.course_name  AS name,
                co.credits      AS credits,
                ap.id           AS periodId,
                ap.start_date   AS periodStart,
                ap.end_date     AS periodEnd
           FROM enrollments e
           JOIN classes c           ON c.id = e.class_id
           JOIN courses co          ON co.id = c.course_id
           JOIN academic_periods ap ON ap.id = c.academic_period_id
          WHERE e.student_id = :studentRowId
            AND e.status <> 'dropped'
          ORDER BY co.course_name ASC, e.id ASC`,
        { replacements: { studentRowId }, type: QueryTypes.SELECT }
    );

    return rows.map(row => ({
        ...row,
        enrollmentId: Number(row.enrollmentId),
        classId: Number(row.classId),
        periodId: Number(row.periodId),
        credits: Number(row.credits)
    }));
}

/**
 * Current course result per enrollment: the result of the newest grading
 * configuration version (ties: the most recent calculation).
 */
async function loadLatestResults(enrollmentIds) {
    if (enrollmentIds.length === 0) return new Map();

    const rows = await sequelize.query(
        `SELECT cr.enrollment_id AS enrollmentId,
                cr.final_score   AS finalScore,
                cr.grade_point   AS gradePoint
           FROM course_results cr
           JOIN grading_configurations gc ON gc.id = cr.grading_configuration_id
          WHERE cr.enrollment_id IN (:enrollmentIds)
          ORDER BY gc.version DESC, cr.calculated_at DESC, cr.id DESC`,
        { replacements: { enrollmentIds }, type: QueryTypes.SELECT }
    );

    const latest = new Map();
    for (const row of rows) {
        const id = Number(row.enrollmentId);
        if (!latest.has(id)) {
            latest.set(id, {
                finalScore: Number(row.finalScore),
                gradePoint: Number(row.gradePoint)
            });
        }
    }
    return latest;
}

/** The period the student is in now (falls back to the most recent one). */
function pickCurrentPeriod(enrollments) {
    if (enrollments.length === 0) return null;

    const now = Date.now();
    const periods = new Map();
    for (const item of enrollments) {
        periods.set(item.periodId, {
            id: item.periodId,
            start: new Date(item.periodStart).getTime(),
            end: new Date(item.periodEnd).getTime()
        });
    }

    const list = [...periods.values()];
    const active = list.find(p => p.start <= now && now <= p.end);
    if (active) return active.id;

    return list.sort((a, b) => b.start - a.start)[0].id;
}

function gradePointAverage(items, results) {
    let credits = 0;
    let points = 0;

    for (const item of items) {
        const result = results.get(item.enrollmentId);
        if (!result) continue;
        credits += item.credits;
        points += item.credits * result.gradePoint;
    }

    return credits > 0 ? round(points / credits) : 0;
}

export async function getStudentProfile(userId) {
    const student = await findStudent(userId);
    if (!student) return null;

    const enrollments = await loadEnrollments(student.id);
    const results = await loadLatestResults(
        enrollments.map(item => item.enrollmentId)
    );

    const currentPeriod = pickCurrentPeriod(enrollments);
    const thisSemester = enrollments.filter(
        item => item.periodId === currentPeriod
    );

    const sum = items => items.reduce((total, item) => total + item.credits, 0);

    return {
        nim: student.studentId,
        name: student.fullName,
        sksSemester: Math.round(sum(thisSemester)),
        sksTotal: Math.round(sum(enrollments)),
        ipSemester: gradePointAverage(thisSemester, results),
        ipCumulative: gradePointAverage(enrollments, results)
    };
}

async function loadAssessments(enrollmentIds) {
    return sequelize.query(
        `SELECT e.id        AS enrollmentId,
                a.id        AS assessmentId,
                a.title     AS title,
                a.type      AS type,
                a.max_score AS maxScore,
                a.due_at    AS dueAt,
                sc.score    AS score
           FROM enrollments e
           JOIN assessments a ON a.class_id = e.class_id
           LEFT JOIN assessment_scores sc
                  ON sc.assessment_id = a.id AND sc.enrollment_id = e.id
          WHERE e.id IN (:enrollmentIds)
          ORDER BY a.due_at ASC, a.id ASC`,
        { replacements: { enrollmentIds }, type: QueryTypes.SELECT }
    );
}

async function loadAttendance(enrollmentIds) {
    return sequelize.query(
        `SELECT e.id          AS enrollmentId,
                s.id          AS sessionId,
                s.session_date AS sessionDate,
                r.status      AS status
           FROM enrollments e
           JOIN attendance_sessions s ON s.class_id = e.class_id
           LEFT JOIN attendance_records r
                  ON r.attendance_session_id = s.id AND r.enrollment_id = e.id
          WHERE e.id IN (:enrollmentIds)
          ORDER BY s.session_date ASC, s.id ASC`,
        { replacements: { enrollmentIds }, type: QueryTypes.SELECT }
    );
}

async function loadSchedules(classIds) {
    try {
        return await sequelize.query(
            `SELECT id,
                    class_id AS classId,
                    day_of_week AS dayOfWeek,
                    room,
                    TIME_FORMAT(start_time, '%H:%i') AS startTime,
                    TIME_FORMAT(end_time, '%H:%i')   AS endTime
               FROM class_schedules
              WHERE class_id IN (:classIds)
              ORDER BY day_of_week ASC, start_time ASC`,
            { replacements: { classIds }, type: QueryTypes.SELECT }
        );
    } catch (error) {
        // Table not created yet: no schedule, not a 500.
        if (error?.original?.code === 'ER_NO_SUCH_TABLE') return [];
        throw error;
    }
}

async function loadFeedback(enrollmentIds) {
    try {
        return await sequelize.query(
            `SELECT enrollment_id AS enrollmentId, title, body
               FROM lecturer_feedback
              WHERE enrollment_id IN (:enrollmentIds)
              ORDER BY created_at DESC, id DESC`,
            { replacements: { enrollmentIds }, type: QueryTypes.SELECT }
        );
    } catch (error) {
        if (error?.original?.code === 'ER_NO_SUCH_TABLE') return [];
        throw error;
    }
}

function buildAssessments(rows, now) {
    return rows.map(row => {
        const hasScore = row.score !== null && row.score !== undefined;
        const due = row.dueAt ? new Date(row.dueAt).getTime() : null;

        // No score and the deadline has passed -> missing. Lateness is not
        // tracked per assessment, so a graded item counts as on time.
        const status =
            !hasScore && due !== null && due < now ? 'missing' : 'onTime';

        return {
            title: row.title,
            status,
            score: hasScore
                ? Math.round(percent(row.score, row.maxScore))
                : null
        };
    });
}

function buildAttendance(rows) {
    const counts = { attend: 0, permit: 0, sick: 0, alpha: 0 };
    const logs = rows.map((row, index) => {
        // A session without a record counts as absent (same as grading).
        let status = 'alpha';
        if (row.status === 'present' || row.status === 'late') status = 'attend';
        else if (row.status === 'excused') status = 'permit';

        counts[status] += 1;

        return {
            title: `Pertemuan ${index + 1} - ${formatDate(row.sessionDate)}`,
            status
        };
    });

    const total = rows.length;
    const attended = counts.attend + counts.permit; // excused counts as attended
    const attendPercent = total > 0 ? Math.round((attended / total) * 100) : 0;

    return { logs, counts, attendPercent };
}

function buildScores(rows) {
    const graded = rows.filter(
        row => row.score !== null && row.score !== undefined
    );

    const assignments = graded.filter(row => row.type === 'assignment');
    const taskScore =
        assignments.length > 0
            ? assignments.reduce(
                  (total, row) => total + percent(row.score, row.maxScore),
                  0
              ) / assignments.length
            : 0;

    const exam = pattern => {
        const found = graded.find(
            row => row.type === 'exam' && pattern.test(row.title)
        );
        return found ? percent(found.score, found.maxScore) : 0;
    };

    return {
        taskScore: Math.round(taskScore),
        utsScore: Math.round(exam(MIDTERM_PATTERN)),
        uasScore: Math.round(exam(FINAL_PATTERN))
    };
}

export async function getStudentCourses(userId) {
    const student = await findStudent(userId);
    if (!student) return null;

    const enrollments = await loadEnrollments(student.id);
    if (enrollments.length === 0) return [];

    const enrollmentIds = enrollments.map(item => item.enrollmentId);
    const classIds = [...new Set(enrollments.map(item => item.classId))];

    const [results, assessmentRows, attendanceRows, scheduleRows, feedbackRows] =
        await Promise.all([
            loadLatestResults(enrollmentIds),
            loadAssessments(enrollmentIds),
            loadAttendance(enrollmentIds),
            loadSchedules(classIds),
            loadFeedback(enrollmentIds)
        ]);

    const assessmentsByEnrollment = groupBy(assessmentRows, 'enrollmentId');
    const attendanceByEnrollment = groupBy(attendanceRows, 'enrollmentId');
    const schedulesByClass = groupBy(scheduleRows, 'classId');
    const feedbackByEnrollment = groupBy(feedbackRows, 'enrollmentId');
    const now = Date.now();

    return enrollments.map((item, index) => {
        const assessmentRowsOfCourse =
            assessmentsByEnrollment.get(item.enrollmentId) ?? [];
        const attendance = buildAttendance(
            attendanceByEnrollment.get(item.enrollmentId) ?? []
        );
        const scores = buildScores(assessmentRowsOfCourse);
        const result = results.get(item.enrollmentId);

        return {
            id: item.classId,
            name: item.name,
            code: item.code,
            colorIndex: index,
            grade: result ? Math.round(result.finalScore) : 0,
            letter: result ? (letterFor(result.finalScore) ?? '-') : '-',
            taskScore: scores.taskScore,
            attendScore: attendance.attendPercent,
            utsScore: scores.utsScore,
            uasScore: scores.uasScore,
            attendPercent: attendance.attendPercent,
            attendCount: attendance.counts.attend,
            permitCount: attendance.counts.permit,
            // The database has no "sick" status; excused covers permits/sick.
            sickCount: attendance.counts.sick,
            alphaCount: attendance.counts.alpha,
            assessments: buildAssessments(assessmentRowsOfCourse, now),
            attendance: attendance.logs,
            feedback: (feedbackByEnrollment.get(item.enrollmentId) ?? []).map(
                row => ({ title: row.title, body: row.body })
            ),
            schedule: (schedulesByClass.get(item.classId) ?? []).map(row => ({
                id: Number(row.id),
                room: row.room ?? '-',
                dayOfWeek: Number(row.dayOfWeek),
                startTime: row.startTime,
                endTime: row.endTime
            }))
        };
    });
}
