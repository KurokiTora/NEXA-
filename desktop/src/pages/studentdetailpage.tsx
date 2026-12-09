import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  api,
  type Assessment,
  type AttendanceItem,
  type AttendanceStatus,
  type GradingWeights,
  type StudentDetail,
} from "../lib/api";
import {
  ATTENDANCE_OPTIONS,
  attendanceStatusLabel,
  attendanceStatusTone,
  formatSessionDate,
} from "../lib/attendance";
import { useDataRevision } from "../hooks/useDataRevision";
import Card from "../component/card";
import NotificationModal from "../component/notificationmodal";
import "../style/editor.css";

const DEFAULT_WEIGHTS: GradingWeights = {
  tugas: 30,
  uts: 20,
  uas: 20,
  kehadiran: 30,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function letterForScore(score: number): string {
  if (score >= 85) return "A";
  if (score >= 80) return "A-";
  if (score >= 75) return "B+";
  if (score >= 70) return "B";
  if (score >= 65) return "B-";
  if (score >= 60) return "C+";
  if (score >= 55) return "C";
  if (score >= 50) return "D";
  return "E";
}

function gradePointForScore(score: number): number {
  if (score >= 85) return 4.0;
  if (score >= 80) return 3.7;
  if (score >= 75) return 3.3;
  if (score >= 70) return 3.0;
  if (score >= 65) return 2.7;
  if (score >= 60) return 2.3;
  if (score >= 55) return 2.0;
  if (score >= 50) return 1.0;
  return 0;
}

function todayDateInput(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function AttendanceEditor({
  item,
  enrollmentId,
  notifyMobile,
  onSaved,
}: {
  item: AttendanceItem;
  enrollmentId: number;
  notifyMobile: boolean;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState<AttendanceStatus>(
    item.status ?? "present"
  );
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    setStatus(item.status ?? "present");
  }, [item.status]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNote("");

    try {
      await api.updateAttendance(
        item.sessionId,
        enrollmentId,
        status,
        notifyMobile
      );
      setNote("Saved");
      onSaved();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="assessment-editor" onSubmit={handleSubmit}>
      <div className="assessment-editor-title">
        <strong>{item.title}</strong>
        <span>
          {formatSessionDate(item.sessionDate)} · Current status:{" "}
          {attendanceStatusLabel(item.status)}
        </span>
      </div>

      <label className="editor-field">
        Attendance status
        <select
          value={status}
          onChange={(event) =>
            setStatus(event.target.value as AttendanceStatus)
          }
        >
          {ATTENDANCE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>

      <div className="editor-actions">
        <button type="submit" className="login-submit" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
        {note && <span className="save-note">{note}</span>}
      </div>
    </form>
  );
}

function AssessmentEditor({
  assessment,
  enrollmentId,
  notifyMobile,
  onSaved,
}: {
  assessment: Assessment;
  enrollmentId: number;
  notifyMobile: boolean;
  onSaved: () => void;
}) {
  const [score, setScore] = useState(
    assessment.score === null ? "" : String(assessment.score)
  );
  const [feedback, setFeedback] = useState(assessment.feedback ?? "");
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNote("");

    try {
      await api.updateAssessment(assessment.assessmentId, enrollmentId, {
        ...(score.trim() === "" ? {} : { score: Number(score) }),
        feedback,
        notifyMobile,
      });
      setNote("Saved");
      onSaved();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="assessment-editor" onSubmit={handleSubmit}>
      <div className="assessment-editor-title">
        <strong>{assessment.title}</strong>
        <span>
          {assessment.type} · max {assessment.maxScore}
        </span>
      </div>

      <label className="editor-field">
        Score
        <input
          type="number"
          min="0"
          max={assessment.maxScore}
          step="0.01"
          value={score}
          onChange={(event) => setScore(event.target.value)}
        />
      </label>

      <label className="editor-field editor-field-wide">
        Lecturer feedback
        <textarea
          rows={2}
          value={feedback}
          placeholder="Write feedback for the student..."
          onChange={(event) => setFeedback(event.target.value)}
        />
      </label>

      <div className="editor-actions">
        <button type="submit" className="login-submit" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </button>
        {note && <span className="save-note">{note}</span>}
      </div>
    </form>
  );
}

export default function StudentDetailPage() {
  const { classId, studentId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<StudentDetail | null>(null);
  const [error, setError] = useState("");
  const [editorMode, setEditorMode] = useState<
    "grade" | "attendance" | "notify" | null
  >(null);
  const [name, setName] = useState("");
  const [weights, setWeights] = useState<GradingWeights>(DEFAULT_WEIGHTS);
  const [notifyOnGradeSave, setNotifyOnGradeSave] = useState(true);
  const [notifyOnAttendanceSave, setNotifyOnAttendanceSave] = useState(true);
  const [newSessionDate, setNewSessionDate] = useState(todayDateInput);
  const [newSessionStatus, setNewSessionStatus] =
    useState<AttendanceStatus>("present");
  const [note, setNote] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [savingWeights, setSavingWeights] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);
  const revision = useDataRevision();

  const load = useCallback(() => {
    if (!classId || !studentId) return;
    api
      .studentDetail(classId, studentId)
      .then((detail) => {
        setData(detail);
        setName(detail.student.name);
        setWeights(detail.grading?.weights ?? DEFAULT_WEIGHTS);
      })
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Failed to load student data."
        )
      );
  }, [classId, studentId]);

  useEffect(load, [load]);

  // Another client changed something: pull the latest values in.
  useEffect(() => {
    if (revision > 0) load();
  }, [revision, load]);

  async function handleSaveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setSavingName(true);
    setNote("");
    try {
      await api.updateStudentName(data.student.id, name.trim());
      setNote("Name saved.");
      load();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Failed to save name.");
    } finally {
      setSavingName(false);
    }
  }

  async function handleSaveWeights(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setSavingWeights(true);
    setNote("");
    try {
      await api.updateGradingWeights(data.class.id, {
        ...weights,
        notifyMobile: notifyOnGradeSave,
      });
      setNote("Grading weights saved and final grade updated.");
      load();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Failed to save weights.");
    } finally {
      setSavingWeights(false);
    }
  }

  function handleResetDefaultWeights() {
    setWeights(DEFAULT_WEIGHTS);
    setNote("Weights reset to default (30 / 20 / 20 / 30). Click Save Weights to apply.");
  }

  async function handleCreateSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setCreatingSession(true);
    setNote("");
    try {
      await api.createAttendanceSession(data.class.id, {
        sessionDate: newSessionDate,
        enrollmentId: data.student.enrollmentId,
        status: newSessionStatus,
        notifyMobile: notifyOnAttendanceSave,
      });
      setNote("Class meeting saved.");
      load();
    } catch (error) {
      setNote(
        error instanceof Error
          ? error.message
          : "Failed to add class meeting."
      );
    } finally {
      setCreatingSession(false);
    }
  }

  function openEditor(mode: "grade" | "attendance" | "notify") {
    setNote("");
    setEditorMode(mode);
  }

  if (error) {
    return (
      <div className="academic-page">
        <p className="login-error">{error}</p>
        <button
          className="academic-back-button"
          onClick={() => navigate(`/classes/${classId}`)}
        >
          ← Back to Students
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="academic-page">
        <p>Loading student data...</p>
      </div>
    );
  }

  const completed = data.assessments.filter(
    (assessment) => assessment.score !== null
  ).length;

  const comp = data.grading.components;
  const wTugas = Number.isFinite(weights.tugas) ? weights.tugas : 0;
  const wUts = Number.isFinite(weights.uts) ? weights.uts : 0;
  const wUas = Number.isFinite(weights.uas) ? weights.uas : 0;
  const wKehadiran = Number.isFinite(weights.kehadiran) ? weights.kehadiran : 0;
  const totalWeight = round2(wTugas + wUts + wUas + wKehadiran);
  const tugasPart = round2(comp.tugasAvg * (wTugas / 100));
  const utsPart = round2(comp.utsScore * (wUts / 100));
  const uasPart = round2(comp.uasScore * (wUas / 100));
  const absensiPart = round2(comp.attendancePercent * (wKehadiran / 100));
  const previewFinal =
    totalWeight > 0
      ? round2(
          (comp.tugasAvg * wTugas +
            comp.utsScore * wUts +
            comp.uasScore * wUas +
            comp.attendancePercent * wKehadiran) /
            totalWeight
        )
      : 0;
  const previewLetter = letterForScore(Math.round(previewFinal));
  const previewGp = gradePointForScore(previewFinal);

  return (
    <div className="academic-page">
      <div className="academic-page-header">
        <div>
          <button
            className="academic-back-button"
            onClick={() => navigate(`/classes/${classId}`)}
          >
            ← Back to Students
          </button>

          <h1>{data.student.name}</h1>
          <p>NIM: {data.student.nim}</p>
        </div>

        <div className="academic-header-actions">
          <button
            type="button"
            className="academic-edit-button"
            onClick={() => openEditor("grade")}
          >
            Edit Grades
          </button>
          <button
            type="button"
            className="academic-edit-button secondary"
            onClick={() => openEditor("attendance")}
          >
            Edit Attendance
          </button>
          <button
            type="button"
            className="academic-edit-button secondary"
            onClick={() => openEditor("notify")}
          >
            Send Notification
          </button>
        </div>
      </div>

      <div className="academic-summary-grid">
        <div className="academic-summary-card">
          <span>Total Assignment</span>
          <strong>{data.assessments.length}</strong>
        </div>

        <div className="academic-summary-card">
          <span>Completed</span>
          <strong>{completed}</strong>
        </div>

        <div className="academic-summary-card">
          <span>Average Grade</span>
          <strong>{data.courseResult?.finalScore ?? "—"}</strong>
        </div>

        <div className="academic-summary-card">
          <span>Attendance</span>
          <strong>
            {data.attendanceSummary.attendancePercent === null
              ? "—"
              : `${data.attendanceSummary.attendancePercent}%`}
          </strong>
        </div>
      </div>

      <div className="academic-detail-columns">
        <section className="academic-detail-column">
          <div className="academic-section-heading">
            <h2>Assignments</h2>
            <span>{data.assessments.length} Assignments</span>
          </div>

          <div className="academic-card-list">
            {data.assessments.map((assessment) => (
              <Card
                key={assessment.assessmentId}
                title={assessment.title}
                status={
                  assessment.score === null ? "Not Completed" : "Completed"
                }
                grade={assessment.score}
              />
            ))}

            {!data.assessments.length && <p>No assignments available.</p>}
          </div>
        </section>

        <section className="academic-detail-column">
          <div className="academic-section-heading">
            <h2>Attendance</h2>
            <span>{data.attendance.length} Class Meetings</span>
          </div>

          <div className="academic-card-list">
            {data.attendance.map((item) => (
              <Card
                key={item.sessionId}
                title={item.title}
                subtitle={formatSessionDate(item.sessionDate)}
                status={attendanceStatusLabel(item.status)}
                statusTone={attendanceStatusTone(item.status)}
              />
            ))}

            {!data.attendance.length && (
              <p>No class meetings available.</p>
            )}
          </div>
        </section>
      </div>

      {editorMode === "grade" && (
        <div
          className="editor-modal-backdrop"
          onClick={() => setEditorMode(null)}
        >
          <section
            className="editor-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-student-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="editor-modal-heading">
              <div>
                <p className="section-eyebrow">EDIT GRADES & DATA</p>
                <h3 id="edit-student-title">{data.student.name}</h3>
                <p className="editor-modal-subtitle">
                  NIM: {data.student.nim} · {data.class.name}
                </p>
              </div>
              <button
                type="button"
                className="editor-modal-close"
                onClick={() => setEditorMode(null)}
                aria-label="Close editor"
              >
                ×
              </button>
            </div>

            <form className="editor-form" onSubmit={handleSaveName}>
              <label className="editor-field">
                Student name
                <input
                  value={name}
                  maxLength={150}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <div className="editor-actions">
                <button
                  type="submit"
                  className="login-submit"
                  disabled={savingName}
                >
                  {savingName ? "Saving..." : "Save Name"}
                </button>
              </div>
            </form>

            <form className="grading-weights-card" onSubmit={handleSaveWeights}>
              <div className="academic-section-heading">
                <h2>Final Grade Percentage</h2>
                <span>Total Weight: {totalWeight}%</span>
              </div>

              <div className="grading-weights-grid">
                <label className="editor-field">
                  Assignments (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={weights.tugas}
                    onChange={(event) =>
                      setWeights((prev) => ({
                        ...prev,
                        tugas: Number(event.target.value),
                      }))
                    }
                  />
                </label>

                <label className="editor-field">
                  UTS (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={weights.uts}
                    onChange={(event) =>
                      setWeights((prev) => ({
                        ...prev,
                        uts: Number(event.target.value),
                      }))
                    }
                  />
                </label>

                <label className="editor-field">
                  UAS (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={weights.uas}
                    onChange={(event) =>
                      setWeights((prev) => ({
                        ...prev,
                        uas: Number(event.target.value),
                      }))
                    }
                  />
                </label>

                <label className="editor-field">
                  Attendance (%)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={weights.kehadiran}
                    onChange={(event) =>
                      setWeights((prev) => ({
                        ...prev,
                        kehadiran: Number(event.target.value),
                      }))
                    }
                  />
                </label>
              </div>

              <div className="grading-breakdown">
                <div className="grading-breakdown-row">
                  <span>
                    Assignments ({comp.tugasTotalScore} ÷ {comp.tugasCount || 0} ={" "}
                    {comp.tugasAvg}) × {wTugas}%
                  </span>
                  <strong>{tugasPart}</strong>
                </div>
                <div className="grading-breakdown-row">
                  <span>
                    UTS ({comp.utsScore}) × {wUts}%
                  </span>
                  <strong>{utsPart}</strong>
                </div>
                <div className="grading-breakdown-row">
                  <span>
                    UAS ({comp.uasScore}) × {wUas}%
                  </span>
                  <strong>{uasPart}</strong>
                </div>
                <div className="grading-breakdown-row">
                  <span>
                    Attendance ({comp.attendedCount}/{comp.totalSessions} ={" "}
                    {comp.attendancePercent}%) × {wKehadiran}%
                  </span>
                  <strong>{absensiPart}</strong>
                </div>
                <div className="grading-breakdown-total">
                  <span>Estimated Final Grade</span>
                  <strong>
                    {previewFinal} ({previewLetter} · GP {previewGp})
                  </strong>
                </div>
              </div>

              {totalWeight !== 100 && (
                <p className="editor-hint">
                  Current total weight is {totalWeight}%. The final grade is
                  normalized to a 0–100 scale (100% total is recommended).
                </p>
              )}

              <label className="editor-checkbox">
                <input
                  type="checkbox"
                  checked={notifyOnGradeSave}
                  onChange={(event) =>
                    setNotifyOnGradeSave(event.target.checked)
                  }
                />
                Send a mobile notification when saving
              </label>

              <div className="editor-actions">
                <button
                  type="submit"
                  className="login-submit"
                  disabled={savingWeights || totalWeight <= 0}
                >
                  {savingWeights ? "Saving..." : "Save Weights & Calculate"}
                </button>
                <button
                  type="button"
                  className="editor-secondary-button"
                  onClick={handleResetDefaultWeights}
                >
                  Reset Default (30/20/20/30)
                </button>
              </div>
            </form>

            {note && <p className="save-note">{note}</p>}

            <div className="editor-modal-section">
              <div className="academic-section-heading">
                <h2>Assignments</h2>
                <span>{data.assessments.length} Assignments</span>
              </div>

              <div className="assessment-editor-list">
                {data.assessments.map((assessment) => (
                  <AssessmentEditor
                    key={assessment.assessmentId}
                    assessment={assessment}
                    enrollmentId={data.student.enrollmentId}
                    notifyMobile={notifyOnGradeSave}
                    onSaved={load}
                  />
                ))}

                {!data.assessments.length && <p>No assignments available.</p>}
              </div>
            </div>

            <p className="editor-hint">
              The final grade is calculated automatically from Assignment, Midterm,
              Final, and Attendance percentages (default 30% / 20% / 20% / 30%)
              and synced to mobile.
            </p>
          </section>
        </div>
      )}

      {editorMode === "attendance" && (
        <div
          className="editor-modal-backdrop"
          onClick={() => setEditorMode(null)}
        >
          <section
            className="editor-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-attendance-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="editor-modal-heading">
              <div>
                <p className="section-eyebrow">EDIT ATTENDANCE</p>
                <h3 id="edit-attendance-title">{data.student.name}</h3>
                <p className="editor-modal-subtitle">
                  NIM: {data.student.nim} · {data.class.name}
                </p>
              </div>
              <button
                type="button"
                className="editor-modal-close"
                onClick={() => setEditorMode(null)}
                aria-label="Close editor"
              >
                ×
              </button>
            </div>

            <div className="attendance-summary-pills">
              <span className="attendance-pill success">
                Present: {data.attendanceSummary.presentCount}
              </span>
              <span className="attendance-pill warning">
                Late: {data.attendanceSummary.lateCount}
              </span>
              <span className="attendance-pill info">
                Excused: {data.attendanceSummary.excusedCount}
              </span>
              <span className="attendance-pill danger">
                Alpha: {data.attendanceSummary.absentCount}
              </span>
            </div>

            <form className="editor-form" onSubmit={handleCreateSession}>
              <label className="editor-field">
                New class meeting date
                <input
                  type="date"
                  value={newSessionDate}
                  onChange={(event) => setNewSessionDate(event.target.value)}
                  required
                />
              </label>
              <label className="editor-field">
                Initial status
                <select
                  value={newSessionStatus}
                  onChange={(event) =>
                    setNewSessionStatus(event.target.value as AttendanceStatus)
                  }
                >
                  {ATTENDANCE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="editor-actions">
                <button
                  type="submit"
                  className="login-submit"
                  disabled={creatingSession}
                >
                  {creatingSession ? "Saving..." : "Add Class Meeting"}
                </button>
              </div>
            </form>

            <label className="editor-checkbox">
              <input
                type="checkbox"
                checked={notifyOnAttendanceSave}
                onChange={(event) =>
                  setNotifyOnAttendanceSave(event.target.checked)
                }
              />
              Send a mobile notification when saving
            </label>

            {note && <p className="save-note">{note}</p>}

            <div className="editor-modal-section">
              <div className="academic-section-heading">
                <h2>Attendance History</h2>
                <span>{data.attendance.length} Class Meetings</span>
              </div>

              <div className="assessment-editor-list">
                {data.attendance.map((item) => (
                  <AttendanceEditor
                    key={item.sessionId}
                    item={item}
                    enrollmentId={data.student.enrollmentId}
                    notifyMobile={notifyOnAttendanceSave}
                    onSaved={load}
                  />
                ))}

                {!data.attendance.length && (
                  <p>
                    No class meetings available. Add a meeting above to record
                    attendance.
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      <NotificationModal
        open={editorMode === "notify"}
        classId={data.class.id}
        enrollmentId={data.student.enrollmentId}
        targetLabel={`${data.student.name} (${data.student.nim})`}
        onClose={() => setEditorMode(null)}
      />
    </div>
  );
}
