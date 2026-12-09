import sequelize from '../config/database.js';

import {
    Class,
    Course,
    Enrollment,
    Student,
    Assessment,
    AssessmentScore,
    AttendanceSession,
    AttendanceRecord,
    GradingConfiguration,
    GradingComponent,
    CourseResult
} from '../models/index.js';

import {
    DEFAULT_WEIGHTS,
    DEFAULT_GRADE_SCALE,
    collectExamTitles,
    computeResults,
    resolveClassSettings,
    sameSettings,
    suggestExamTitles,
    validateGradingSettings
} from './gradingcalc.js';

/* ------------------------------------------------------------------ */
/* Loading                                                             */
/* ------------------------------------------------------------------ */

async function findLecturerClasses(lecturerId, transaction) {
    return Class.findAll({
        where: { lecturerId },
        include: [{ model: Course, as: 'course', attributes: ['courseName'] }],
        order: [['classCode', 'ASC']],
        transaction
    });
}

/**
 * score / maxScore as a percentage, same formula as courseresultservice.
 * An invalid score (negative, above the maximum, not a number) returns null:
 * it is treated as "no data" instead of inventing a number.
 */
function toPercent(score, maxScore) {
    const value = Number(score);
    const max = Number(maxScore);

    if (
        !Number.isFinite(value) ||
        !Number.isFinite(max) ||
        max <= 0 ||
        value < 0 ||
        value > max
    ) {
        return null;
    }

    return (value / max) * 100;
}

/**
 * Loads everything needed to calculate the results of one class.
 */
async function loadClassData(classId, transaction) {
    const enrollments = await Enrollment.findAll({
        where: { classId, status: 'active' },
        include: [
            {
                model: Student,
                as: 'student',
                attributes: ['id', 'studentId', 'fullName'],
                required: true
            }
        ],
        order: [[{ model: Student, as: 'student' }, 'fullName', 'ASC']],
        transaction
    });

    const assessments = await Assessment.findAll({
        where: { classId },
        attributes: ['id', 'title', 'type', 'maxScore'],
        order: [['id', 'ASC']],
        raw: true,
        transaction
    });

    const enrollmentIds = enrollments.map(item => item.id);
    const assessmentById = new Map(
        assessments.map(item => [Number(item.id), item])
    );

    const scores =
        enrollmentIds.length && assessments.length
            ? await AssessmentScore.findAll({
                  where: {
                      enrollmentId: enrollmentIds,
                      assessmentId: assessments.map(item => item.id)
                  },
                  attributes: ['enrollmentId', 'assessmentId', 'score'],
                  raw: true,
                  transaction
              })
            : [];

    const sessions = await AttendanceSession.findAll({
        where: { classId },
        attributes: ['id'],
        raw: true,
        transaction
    });

    const records =
        sessions.length && enrollmentIds.length
            ? await AttendanceRecord.findAll({
                  where: {
                      attendanceSessionId: sessions.map(item => item.id),
                      enrollmentId: enrollmentIds
                  },
                  attributes: ['attendanceSessionId', 'enrollmentId', 'status'],
                  raw: true,
                  transaction
              })
            : [];

    // --- assignment averages and exam percentages per enrollment
    const assignmentPercentages = new Map();
    const examPercentages = new Map();

    for (const row of scores) {
        const assessment = assessmentById.get(Number(row.assessmentId));
        if (!assessment) continue;

        const percent = toPercent(row.score, assessment.maxScore);
        if (percent === null) continue;

        const enrollmentId = Number(row.enrollmentId);

        if (assessment.type === 'assignment') {
            if (!assignmentPercentages.has(enrollmentId)) {
                assignmentPercentages.set(enrollmentId, []);
            }
            assignmentPercentages.get(enrollmentId).push(percent);
        } else if (assessment.type === 'exam') {
            if (!examPercentages.has(enrollmentId)) {
                examPercentages.set(enrollmentId, new Map());
            }
            examPercentages
                .get(enrollmentId)
                .set(Number(assessment.id), percent);
        }
    }

    // --- attendance: one status per session, a missing record = absent
    const recordKey = (sessionId, enrollmentId) =>
        `${Number(sessionId)}:${Number(enrollmentId)}`;

    const recordMap = new Map(
        records.map(row => [
            recordKey(row.attendanceSessionId, row.enrollmentId),
            row.status
        ])
    );

    const attendanceStatuses = new Map();

    for (const enrollmentId of enrollmentIds) {
        attendanceStatuses.set(
            Number(enrollmentId),
            sessions.map(
                session =>
                    recordMap.get(recordKey(session.id, enrollmentId)) ??
                    'absent'
            )
        );
    }

    return {
        exams: assessments
            .filter(item => item.type === 'exam')
            .map(item => ({
                id: Number(item.id),
                title: item.title,
                maxScore: Number(item.maxScore)
            })),
        data: {
            students: enrollments.map(item => ({
                enrollmentId: Number(item.id),
                studentId: Number(item.student.id),
                fullName: item.student.fullName,
                studentNumber: item.student.studentId
            })),
            assignmentPercentages,
            examPercentages,
            attendanceStatuses
        }
    };
}

/* ------------------------------------------------------------------ */
/* Saved configuration (grading_configurations + grading_components)   */
/* ------------------------------------------------------------------ */

const COMPONENT_NAMES = {
    assignments: 'Assignments',
    attendance: 'Attendance',
    midterm: 'Midterm',
    finalExam: 'Final Exam'
};

async function getLatestConfiguration(classId, transaction, lock = false) {
    const config = await GradingConfiguration.findOne({
        where: { classId },
        order: [['version', 'DESC']],
        transaction,
        ...(lock && transaction ? { lock: transaction.LOCK.UPDATE } : {})
    });

    if (!config) return null;

    const components = await GradingComponent.findAll({
        where: { gradingConfigurationId: config.id },
        transaction
    });

    const byName = name => components.find(item => item.name === name);

    const assessmentId = name => {
        const value = byName(name)?.assessmentId;
        return value === null || value === undefined ? null : Number(value);
    };

    return {
        config,
        settings: {
            weights: {
                assignments: Number(byName(COMPONENT_NAMES.assignments)?.weight ?? 0),
                attendance: Number(byName(COMPONENT_NAMES.attendance)?.weight ?? 0),
                midterm: Number(byName(COMPONENT_NAMES.midterm)?.weight ?? 0),
                finalExam: Number(byName(COMPONENT_NAMES.finalExam)?.weight ?? 0)
            },
            midtermAssessmentId: assessmentId(COMPONENT_NAMES.midterm),
            finalExamAssessmentId: assessmentId(COMPONENT_NAMES.finalExam)
        }
    };
}

function toApiRow(row, classItem) {
    // enrollmentId is internal; the page does not need it
    const { enrollmentId, ...rest } = row;

    return {
        classId: Number(classItem.id),
        classCode: classItem.classCode,
        ...rest
    };
}

/**
 * Loads every class of the lecturer with its data and latest saved
 * grading configuration.
 */
async function loadLecturerState(lecturerId, transaction, lock = false) {
    const classes = await findLecturerClasses(lecturerId, transaction);
    const loaded = [];

    for (const classItem of classes) {
        const { exams, data } = await loadClassData(classItem.id, transaction);
        const latest = await getLatestConfiguration(
            classItem.id,
            transaction,
            lock
        );

        loaded.push({ classItem, exams, data, latest });
    }

    return loaded;
}

/**
 * One setting for all classes: the most recently saved configuration of any
 * class is the lecturer's current setting (exams are shown by title).
 */
function deriveSavedSettings(loaded) {
    const candidates = loaded
        .filter(item => item.latest)
        .sort(
            (a, b) =>
                new Date(b.latest.config.createdAt) -
                    new Date(a.latest.config.createdAt) ||
                Number(b.latest.config.id) - Number(a.latest.config.id)
        );

    if (candidates.length === 0) return null;

    const source = candidates[0];

    const titleOf = id =>
        id === null || id === undefined
            ? null
            : (source.exams.find(exam => Number(exam.id) === Number(id))
                  ?.title ?? null);

    return {
        settings: {
            weights: source.latest.settings.weights,
            midtermTitle: titleOf(source.latest.settings.midtermAssessmentId),
            finalExamTitle: titleOf(source.latest.settings.finalExamAssessmentId)
        },
        savedAt: new Date(source.latest.config.createdAt).toISOString()
    };
}

/* ------------------------------------------------------------------ */
/* Public API (one grading setting for ALL classes of the lecturer)    */
/* ------------------------------------------------------------------ */

/**
 * Current setting of the lecturer, the exams each class will use, and the
 * results those settings produce for every class.
 */
export async function getLecturerGrading(lecturerId) {
    const loaded = await loadLecturerState(lecturerId);

    const examTitles = collectExamTitles(loaded.map(item => item.exams));
    const saved = deriveSavedSettings(loaded);

    const settings = saved
        ? saved.settings
        : {
              weights: { ...DEFAULT_WEIGHTS },
              ...suggestExamTitles(examTitles)
          };

    return {
        configuration: saved ? { savedAt: saved.savedAt } : null,
        settings,
        defaults: { ...DEFAULT_WEIGHTS },
        examTitles,
        gradeScale: DEFAULT_GRADE_SCALE.map(item => ({ ...item })),
        classes: loaded.map(item => {
            const resolved = resolveClassSettings(settings, item.exams);

            return {
                id: Number(item.classItem.id),
                classCode: item.classItem.classCode,
                courseName: item.classItem.course.courseName,
                studentCount: item.data.students.length,
                version: item.latest ? Number(item.latest.config.version) : null,
                synced:
                    !!item.latest && sameSettings(item.latest.settings, resolved),
                // exams this class has, so the page can warn when the chosen
                // midterm / final exam does not exist in a class
                examTitles: item.exams.map(exam => exam.title)
            };
        }),
        results: loaded.flatMap(item =>
            computeResults(
                item.data,
                resolveClassSettings(settings, item.exams)
            ).map(row => toApiRow(row, item.classItem))
        )
    };
}

/**
 * Calculates results for the settings in `body` for every class WITHOUT
 * saving anything. Returns { error } or { results }.
 */
export async function previewLecturerGrading(lecturerId, body) {
    const loaded = await loadLecturerState(lecturerId);

    const { settings, error } = validateGradingSettings(
        body,
        collectExamTitles(loaded.map(item => item.exams))
    );

    if (error) return { error };

    return {
        results: loaded.flatMap(item =>
            computeResults(
                item.data,
                resolveClassSettings(settings, item.exams)
            ).map(row => toApiRow(row, item.classItem))
        )
    };
}

/**
 * Applies the settings to ALL classes of the lecturer in one transaction.
 *
 * For each class: a class whose saved settings already match only gets its
 * results recalculated; otherwise a NEW version is created and the results
 * of that version are stored.
 *
 * Returns { error } or the summary.
 */
export async function saveLecturerGrading(lecturer, body) {
    return sequelize.transaction(async transaction => {
        const loaded = await loadLecturerState(lecturer.id, transaction, true);

        if (loaded.length === 0) {
            return { error: 'You have no classes yet.' };
        }

        const { settings, error } = validateGradingSettings(
            body,
            collectExamTitles(loaded.map(item => item.exams))
        );

        if (error) return { error };

        const summary = [];

        for (const item of loaded) {
            const resolved = resolveClassSettings(settings, item.exams);
            const unchanged =
                item.latest && sameSettings(item.latest.settings, resolved);

            let configuration;

            if (unchanged) {
                configuration = item.latest.config;
            } else {
                configuration = await GradingConfiguration.create(
                    {
                        classId: item.classItem.id,
                        version:
                            (item.latest ? Number(item.latest.config.version) : 0) +
                            1,
                        createdBy: lecturer.id,
                        createdAt: new Date()
                    },
                    { transaction }
                );

                await GradingComponent.bulkCreate(
                    [
                        {
                            gradingConfigurationId: configuration.id,
                            name: COMPONENT_NAMES.assignments,
                            componentType: 'assignment_average',
                            weight: resolved.weights.assignments,
                            assessmentId: null
                        },
                        {
                            gradingConfigurationId: configuration.id,
                            name: COMPONENT_NAMES.attendance,
                            componentType: 'attendance',
                            weight: resolved.weights.attendance,
                            assessmentId: null
                        },
                        {
                            gradingConfigurationId: configuration.id,
                            name: COMPONENT_NAMES.midterm,
                            componentType: 'assessment',
                            weight: resolved.weights.midterm,
                            assessmentId: resolved.midtermAssessmentId
                        },
                        {
                            gradingConfigurationId: configuration.id,
                            name: COMPONENT_NAMES.finalExam,
                            componentType: 'assessment',
                            weight: resolved.weights.finalExam,
                            assessmentId: resolved.finalExamAssessmentId
                        }
                    ],
                    { transaction }
                );
            }

            const results = computeResults(item.data, resolved);
            const complete = results.filter(row => row.complete);
            const incomplete = results.filter(row => !row.complete);
            const calculatedAt = new Date();

            if (complete.length > 0) {
                await CourseResult.bulkCreate(
                    complete.map(row => ({
                        enrollmentId: row.enrollmentId,
                        gradingConfigurationId: configuration.id,
                        finalScore: row.finalScore,
                        gradePoint: row.gradePoint,
                        calculatedAt
                    })),
                    {
                        transaction,
                        updateOnDuplicate: [
                            'finalScore',
                            'gradePoint',
                            'calculatedAt'
                        ]
                    }
                );
            }

            // A student who is no longer complete must not keep an old result.
            if (incomplete.length > 0) {
                await CourseResult.destroy({
                    where: {
                        gradingConfigurationId: configuration.id,
                        enrollmentId: incomplete.map(row => row.enrollmentId)
                    },
                    transaction
                });
            }

            summary.push({
                classId: Number(item.classItem.id),
                classCode: item.classItem.classCode,
                version: Number(configuration.version),
                newVersion: !unchanged,
                calculated: complete.length,
                incomplete: incomplete.length
            });
        }

        return {
            classes: summary,
            newVersions: summary.filter(item => item.newVersion).length,
            calculated: summary.reduce((sum, item) => sum + item.calculated, 0),
            incomplete: summary.reduce((sum, item) => sum + item.incomplete, 0)
        };
    });
}