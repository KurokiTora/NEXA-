/**
 * Pure grading logic (no database access).
 *
 * The final score of a student in a class is the weighted sum of four
 * components, each expressed as a percentage (0-100):
 *
 *   assignments : average of the student's graded assignments
 *   attendance  : attendance percentage over all class sessions
 *   midterm     : score of the exam the lecturer picked as midterm
 *   finalExam   : score of the exam the lecturer picked as final exam
 *
 * The lecturer chooses the four weights per class; they must add up to 100.
 */
import { calculateAttendancePercentage } from './attendanceservice.js';
import { convertToGradePoint, GRADE_WEIGHTS } from './gradingservice.js';

export const WEIGHT_KEYS = Object.freeze([
    'assignments',
    'attendance',
    'midterm',
    'finalExam'
]);

export const COMPONENT_LABELS = Object.freeze({
    assignments: 'Assignments',
    attendance: 'Attendance',
    midterm: 'Midterm',
    finalExam: 'Final Exam'
});

// Same defaults that were hard-coded before (40 / 30 / 15 / 15).
export const DEFAULT_WEIGHTS = Object.freeze({ ...GRADE_WEIGHTS });

// Default grade scale (letter, minimum score, grade point).
export const DEFAULT_GRADE_SCALE = Object.freeze([
    { letter: 'A', minScore: 80, gradePoint: 4.0 },
    { letter: 'B+', minScore: 75, gradePoint: 3.5 },
    { letter: 'B', minScore: 70, gradePoint: 3.0 },
    { letter: 'C+', minScore: 65, gradePoint: 2.5 },
    { letter: 'C', minScore: 55, gradePoint: 2.0 },
    { letter: 'D', minScore: 40, gradePoint: 1.0 },
    { letter: 'E', minScore: 0, gradePoint: 0 }
]);

function round(value, digits = 2) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}

export function letterFor(finalScore, scale = DEFAULT_GRADE_SCALE) {
    const sorted = [...scale].sort((a, b) => b.minScore - a.minScore);
    return sorted.find(grade => finalScore >= grade.minScore)?.letter ?? null;
}

export function normalizeTitle(title) {
    return String(title ?? '').trim().toLowerCase();
}

/**
 * Distinct exam titles across several classes (first spelling wins).
 * examLists = [[{ title }, ...], ...]
 */
export function collectExamTitles(examLists) {
    const seen = new Map();

    for (const exams of examLists) {
        for (const exam of exams) {
            const key = normalizeTitle(exam.title);

            if (key && !seen.has(key)) {
                seen.set(key, String(exam.title).trim());
            }
        }
    }

    return [...seen.values()];
}

/**
 * Picks sensible default exam titles from a list of titles.
 */
export function suggestExamTitles(titles) {
    const find = pattern => titles.find(title => pattern.test(title)) ?? null;

    return {
        midtermTitle: find(/mid|uts|tengah/i),
        finalExamTitle: find(/final|uas|akhir/i)
    };
}

/**
 * Turns the lecturer-wide settings (exams chosen by TITLE) into the settings
 * of one class (exams as assessment ids of that class).
 * exams = [{ id, title }] of the class. A missing exam becomes null.
 */
export function resolveClassSettings(settings, exams) {
    const find = title => {
        if (!title) return null;
        const key = normalizeTitle(title);
        const exam = exams.find(item => normalizeTitle(item.title) === key);
        return exam ? Number(exam.id) : null;
    };

    return {
        weights: settings.weights,
        midtermAssessmentId: find(settings.midtermTitle),
        finalExamAssessmentId: find(settings.finalExamTitle)
    };
}

function parseOptionalTitle(value, label) {
    if (value === null || value === undefined) return { title: null };

    if (typeof value !== 'string') {
        return { error: `${label} is invalid.` };
    }

    const title = value.trim();

    return { title: title === '' ? null : title };
}

/**
 * Validates the settings sent by the lecturer.
 *
 * @param {object} input   { weights, midtermTitle, finalExamTitle }
 * @param {string[]} examTitles  distinct exam titles across the lecturer's classes
 * @returns {{ settings } | { error }}
 */
export function validateGradingSettings(input, examTitles) {
    if (!input || typeof input !== 'object') {
        return { error: 'Grading settings are required.' };
    }

    const raw = input.weights;

    if (!raw || typeof raw !== 'object') {
        return { error: 'Weights are required.' };
    }

    const weights = {};

    for (const key of WEIGHT_KEYS) {
        const label = COMPONENT_LABELS[key];
        const value = raw[key];

        if (typeof value !== 'number' || !Number.isFinite(value)) {
            return { error: `${label} weight must be a number.` };
        }

        if (value < 0 || value > 100) {
            return { error: `${label} weight must be between 0 and 100.` };
        }

        if (round(value, 2) !== value) {
            return {
                error: `${label} weight can have at most 2 decimal places.`
            };
        }

        weights[key] = value;
    }

    const total = WEIGHT_KEYS.reduce((sum, key) => sum + weights[key], 0);

    if (Math.abs(total - 100) > 0.005) {
        return {
            error: `Total weight must be exactly 100% (currently ${round(total, 2)}%).`
        };
    }

    const midterm = parseOptionalTitle(input.midtermTitle, 'Midterm exam');
    if (midterm.error) return { error: midterm.error };

    const finalExam = parseOptionalTitle(input.finalExamTitle, 'Final exam');
    if (finalExam.error) return { error: finalExam.error };

    if (weights.midterm > 0 && midterm.title === null) {
        return { error: 'Select the midterm exam.' };
    }

    if (weights.finalExam > 0 && finalExam.title === null) {
        return { error: 'Select the final exam.' };
    }

    const known = new Set(examTitles.map(normalizeTitle));

    if (midterm.title !== null && !known.has(normalizeTitle(midterm.title))) {
        return { error: 'The midterm must be an exam of one of your classes.' };
    }

    if (
        finalExam.title !== null &&
        !known.has(normalizeTitle(finalExam.title))
    ) {
        return { error: 'The final exam must be an exam of one of your classes.' };
    }

    if (
        midterm.title !== null &&
        normalizeTitle(midterm.title) === normalizeTitle(finalExam.title)
    ) {
        return {
            error: 'Midterm and final exam must be different assessments.'
        };
    }

    return {
        settings: {
            weights,
            midtermTitle: midterm.title,
            finalExamTitle: finalExam.title
        }
    };
}

export function sameSettings(a, b) {
    return (
        WEIGHT_KEYS.every(
            key => round(a.weights[key], 2) === round(b.weights[key], 2)
        ) &&
        (a.midtermAssessmentId ?? null) === (b.midtermAssessmentId ?? null) &&
        (a.finalExamAssessmentId ?? null) === (b.finalExamAssessmentId ?? null)
    );
}

/**
 * Computes every student's components, final score, letter and grade point.
 *
 * data = {
 *   students: [{ enrollmentId, studentId, fullName, studentNumber }],
 *   assignmentPercentages: Map<enrollmentId, number[]>,
 *   examPercentages: Map<enrollmentId, Map<assessmentId, number>>,
 *   attendanceStatuses: Map<enrollmentId, string[]>  // one entry per session
 * }
 *
 * A student is "complete" only when every component with a weight above 0
 * has data. Incomplete students get no final score (nothing is invented).
 */
export function computeResults(data, settings, scale = DEFAULT_GRADE_SCALE) {
    const { weights, midtermAssessmentId, finalExamAssessmentId } = settings;

    return data.students.map(student => {
        const id = student.enrollmentId;

        const assignmentList = data.assignmentPercentages.get(id) ?? [];
        const statuses = data.attendanceStatuses.get(id) ?? [];
        const exams = data.examPercentages.get(id) ?? new Map();

        const components = {
            assignments: assignmentList.length
                ? assignmentList.reduce((a, b) => a + b, 0) /
                  assignmentList.length
                : null,
            attendance: statuses.length
                ? calculateAttendancePercentage(statuses)
                : null,
            midterm:
                midtermAssessmentId !== null &&
                exams.has(midtermAssessmentId)
                    ? exams.get(midtermAssessmentId)
                    : null,
            finalExam:
                finalExamAssessmentId !== null &&
                exams.has(finalExamAssessmentId)
                    ? exams.get(finalExamAssessmentId)
                    : null
        };

        const missing = WEIGHT_KEYS.filter(
            key => weights[key] > 0 && components[key] === null
        ).map(key => COMPONENT_LABELS[key]);

        const complete = missing.length === 0;

        let finalScore = null;
        let gradePoint = null;
        let letter = null;

        if (complete) {
            const sum = WEIGHT_KEYS.reduce(
                (total, key) =>
                    total + (components[key] ?? 0) * (weights[key] / 100),
                0
            );

            // Same rounding as gradingservice.calculateFinalScore (toFixed(2))
            finalScore = Number(sum.toFixed(2));
            gradePoint = convertToGradePoint(finalScore, scale);
            letter = letterFor(finalScore, scale);
        }

        return {
            enrollmentId: id,
            studentId: student.studentId,
            fullName: student.fullName,
            studentNumber: student.studentNumber,
            assignments:
                components.assignments === null
                    ? null
                    : round(components.assignments, 2),
            attendance: components.attendance,
            midterm:
                components.midterm === null ? null : round(components.midterm, 2),
            finalExam:
                components.finalExam === null
                    ? null
                    : round(components.finalExam, 2),
            finalScore,
            letter,
            gradePoint,
            complete,
            missing
        };
    });
}