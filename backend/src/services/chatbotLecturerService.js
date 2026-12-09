import {
    Assessment,
    Assignment,
    Enrollment,
    Submission
} from '../models/index.js';

import { findLecturerByUserId } from './lecturerservice.js';
import { getLecturerGrading } from './gradingconfigservice.js';

// A student below this attendance percentage counts as "low participation".
const LOW_ATTENDANCE = 75;

function round(value, digits = 1) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}

// Mean of the numbers in the list (null entries are ignored); null if none.
function mean(values) {
    const numbers = values.filter(
        value => typeof value === 'number' && Number.isFinite(value)
    );

    return numbers.length
        ? round(numbers.reduce((a, b) => a + b, 0) / numbers.length)
        : null;
}

const show = (value, unit = '') =>
    value === null ? 'belum ada data' : `${value}${unit}`;

/**
 * Assignment submission rate per class:
 * submissions made / (assignments x active students).
 */
async function getSubmissionStats(classIds) {
    const stats = new Map(
        classIds.map(id => [id, { submitted: 0, expected: 0 }])
    );

    if (classIds.length === 0) return stats;

    const assignments = await Assignment.findAll({
        include: [
            {
                model: Assessment,
                as: 'assessment',
                attributes: ['classId'],
                where: { classId: classIds },
                required: true
            }
        ]
    });

    const enrollments = await Enrollment.findAll({
        where: { classId: classIds, status: 'active' },
        attributes: ['id', 'classId']
    });

    const assignmentsByClass = new Map();
    const enrollmentClass = new Map();

    for (const item of assignments) {
        const classId = Number(item.assessment.classId);
        assignmentsByClass.set(classId, [
            ...(assignmentsByClass.get(classId) ?? []),
            Number(item.id)
        ]);
    }

    for (const item of enrollments) {
        enrollmentClass.set(Number(item.id), Number(item.classId));
    }

    for (const classId of classIds) {
        const students = enrollments.filter(
            item => Number(item.classId) === classId
        ).length;

        stats.get(classId).expected =
            (assignmentsByClass.get(classId)?.length ?? 0) * students;
    }

    const allAssignmentIds = [...assignmentsByClass.values()].flat();

    if (allAssignmentIds.length && enrollmentClass.size) {
        const submissions = await Submission.findAll({
            where: {
                assignmentId: allAssignmentIds,
                enrollmentId: [...enrollmentClass.keys()]
            },
            attributes: ['assignmentId', 'enrollmentId'],
            raw: true
        });

        for (const row of submissions) {
            const classId = enrollmentClass.get(Number(row.enrollmentId));
            const assigned = assignmentsByClass.get(classId) ?? [];

            // Count only submissions to assignments of the student's own class
            if (assigned.includes(Number(row.assignmentId))) {
                stats.get(classId).submitted += 1;
            }
        }
    }

    return stats;
}

/**
 * Plain-text summary of the lecturer's classes for the chatbot:
 * average scores, attendance ("participation") and assignment submissions.
 * Only aggregates are sent, no student names.
 *
 * Returns null when the user is not a lecturer or has no classes.
 */
export async function buildLecturerChatContext(userId) {
    const lecturer = await findLecturerByUserId(userId);

    if (!lecturer) return null;

    const grading = await getLecturerGrading(lecturer.id);

    if (grading.classes.length === 0) return null;

    const submissionStats = await getSubmissionStats(
        grading.classes.map(item => item.id)
    );

    const weights = grading.settings.weights;

    const lines = grading.classes.map(info => {
        const rows = grading.results.filter(row => row.classId === info.id);
        const complete = rows.filter(row => row.complete);
        const lowAttendance = rows.filter(
            row => row.attendance !== null && row.attendance < LOW_ATTENDANCE
        ).length;

        const submission = submissionStats.get(info.id);
        const submissionRate = submission.expected
            ? round((submission.submitted / submission.expected) * 100)
            : null;

        return [
            `Kelas ${info.classCode} (${info.courseName}), ${info.studentCount} mahasiswa aktif:`,
            `- Rata-rata nilai tugas: ${show(mean(rows.map(r => r.assignments)))}`,
            `- Rata-rata nilai UTS/Midterm: ${show(mean(rows.map(r => r.midterm)))}`,
            `- Rata-rata nilai UAS/Final Exam: ${show(mean(rows.map(r => r.finalExam)))}`,
            `- Rata-rata nilai akhir: ${show(mean(complete.map(r => r.finalScore)))} ` +
                `(dari ${complete.length} mahasiswa yang datanya lengkap, ${rows.length - complete.length} belum lengkap)`,
            `- Partisipasi: rata-rata kehadiran ${show(mean(rows.map(r => r.attendance)), '%')}, ` +
                `${lowAttendance} mahasiswa dengan kehadiran di bawah ${LOW_ATTENDANCE}%`,
            `- Pengumpulan tugas: ${submission.submitted} dari ${submission.expected} ` +
                `(${show(submissionRate, '%')})`
        ].join('\n');
    });

    const all = grading.results;
    const allComplete = all.filter(row => row.complete);

    return [
        `Bobot nilai akhir yang dipakai dosen: tugas ${weights.assignments}%, ` +
            `kehadiran ${weights.attendance}%, UTS ${weights.midterm}%, UAS ${weights.finalExam}%.`,
        ...lines,
        `Seluruh kelas: ${all.length} mahasiswa, rata-rata nilai akhir ` +
            `${show(mean(allComplete.map(r => r.finalScore)))}, ` +
            `rata-rata kehadiran ${show(mean(all.map(r => r.attendance)), '%')}.`
    ].join('\n');
}
