import { QueryTypes } from 'sequelize';

import sequelize from '../config/database.js';

import { Class, Course, Enrollment, Student } from '../models/index.js';

const MAX_TITLE_LENGTH = 150;
const MAX_BODY_LENGTH = 2000;

async function findActiveEnrollment(lecturerId, classId, studentId) {
    const classItem = await Class.findOne({
        where: { id: classId, lecturerId },
        include: [{ model: Course, as: 'course', attributes: ['courseName'] }]
    });

    if (!classItem) return null;

    const enrollment = await Enrollment.findOne({
        where: { classId, studentId, status: 'active' },
        include: [
            {
                model: Student,
                as: 'student',
                attributes: ['id', 'studentId', 'fullName'],
                required: true
            }
        ]
    });

    if (!enrollment) return null;

    return { classItem, enrollment };
}

function toEntry(row) {
    return {
        id: Number(row.id),
        title: row.title,
        body: row.body,
        createdAt: new Date(row.createdAt).toISOString()
    };
}

/**
 * Validates the POST body. Returns { title, body } or { error }.
 */
export function validateFeedback(input) {
    const title = typeof input?.title === 'string' ? input.title.trim() : '';
    const body = typeof input?.body === 'string' ? input.body.trim() : '';

    if (!title) return { error: 'Title cannot be empty.' };

    if (title.length > MAX_TITLE_LENGTH) {
        return { error: `Title must be at most ${MAX_TITLE_LENGTH} characters.` };
    }

    if (!body) return { error: 'Feedback cannot be empty.' };

    if (body.length > MAX_BODY_LENGTH) {
        return { error: `Feedback must be at most ${MAX_BODY_LENGTH} characters.` };
    }

    return { title, body };
}

/**
 * Feedback the lecturer has given to one student of one class.
 * Returns null when the student is not in a class owned by the lecturer.
 */
export async function getStudentFeedback(lecturerId, classId, studentId) {
    const found = await findActiveEnrollment(lecturerId, classId, studentId);

    if (!found) return null;

    const { classItem, enrollment } = found;

    let rows = [];

    try {
        rows = await sequelize.query(
            `SELECT id, title, body, created_at AS createdAt
               FROM lecturer_feedback
              WHERE enrollment_id = :enrollmentId
              ORDER BY created_at DESC, id DESC`,
            {
                replacements: { enrollmentId: enrollment.id },
                type: QueryTypes.SELECT
            }
        );
    } catch (error) {
        // Table not created yet: behave as "no feedback yet"
        if (error?.original?.code !== 'ER_NO_SUCH_TABLE') throw error;
    }

    return {
        student: {
            id: Number(enrollment.student.id),
            fullName: enrollment.student.fullName,
            studentNumber: enrollment.student.studentId
        },
        classCode: classItem.classCode,
        courseName: classItem.course.courseName,
        feedback: rows.map(toEntry)
    };
}

export async function addStudentFeedback(
    lecturerId,
    classId,
    studentId,
    { title, body }
) {
    const found = await findActiveEnrollment(lecturerId, classId, studentId);

    if (!found) return null;

    const [insertedId] = await sequelize.query(
        `INSERT INTO lecturer_feedback (enrollment_id, title, body)
         VALUES (:enrollmentId, :title, :body)`,
        {
            replacements: { enrollmentId: found.enrollment.id, title, body },
            type: QueryTypes.INSERT
        }
    );

    const [row] = await sequelize.query(
        `SELECT id, title, body, created_at AS createdAt
           FROM lecturer_feedback
          WHERE id = :id`,
        { replacements: { id: insertedId }, type: QueryTypes.SELECT }
    );

    return toEntry(row);
}
