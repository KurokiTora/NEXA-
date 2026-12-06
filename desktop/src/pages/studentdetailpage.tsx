import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  api,
  type Assessment,
  type StudentDetail,
} from "../lib/api";
import Card from "../component/card";
import "../style/editor.css";

function AssessmentEditor({
  assessment,
  enrollmentId,
  onSaved,
}: {
  assessment: Assessment;
  enrollmentId: number;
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
      });
      setNote("Tersimpan");
      onSaved();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="assessment-editor" onSubmit={handleSubmit}>
      <div className="assessment-editor-title">
        <strong>{assessment.title}</strong>
        <span>
          {assessment.type} · maks {assessment.maxScore}
        </span>
      </div>

      <label className="editor-field">
        Skor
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
        Feedback dosen
        <textarea
          rows={2}
          value={feedback}
          placeholder="Tulis feedback untuk mahasiswa..."
          onChange={(event) => setFeedback(event.target.value)}
        />
      </label>

      <div className="editor-actions">
        <button type="submit" className="login-submit" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan"}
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
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [finalScore, setFinalScore] = useState("");
  const [note, setNote] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [savingScore, setSavingScore] = useState(false);

  const load = useCallback(() => {
    if (!classId || !studentId) return;
    api
      .studentDetail(classId, studentId)
      .then((detail) => {
        setData(detail);
        setName(detail.student.name);
        setFinalScore(
          detail.courseResult === null
            ? ""
            : String(detail.courseResult.finalScore)
        );
      })
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Gagal memuat data mahasiswa."
        )
      );
  }, [classId, studentId]);

  useEffect(load, [load]);

  async function handleSaveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data) return;
    setSavingName(true);
    setNote("");
    try {
      await api.updateStudentName(data.student.id, name.trim());
      setNote("Nama tersimpan.");
      load();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Gagal menyimpan nama.");
    } finally {
      setSavingName(false);
    }
  }

  async function handleSaveScore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.courseResult) return;
    setSavingScore(true);
    setNote("");
    try {
      await api.updateCourseResult(
        data.courseResult.id,
        Number(finalScore)
      );
      setNote("Nilai akhir tersimpan.");
      load();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Gagal menyimpan nilai.");
    } finally {
      setSavingScore(false);
    }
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
        <p>Memuat data mahasiswa...</p>
      </div>
    );
  }

  const completed = data.assessments.filter(
    (assessment) => assessment.score !== null
  ).length;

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

        <button
          type="button"
          className="academic-edit-button"
          onClick={() => setEditing(true)}
        >
          Edit Data
        </button>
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
      </div>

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

        {!data.assessments.length && <p>Belum ada assignment.</p>}
      </div>

      {editing && (
        <div
          className="editor-modal-backdrop"
          onClick={() => setEditing(false)}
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
                <p className="section-eyebrow">EDIT STUDENT DATA</p>
                <h3 id="edit-student-title">{data.student.name}</h3>
                <p className="editor-modal-subtitle">
                  NIM: {data.student.nim} · {data.class.name}
                </p>
              </div>
              <button
                type="button"
                className="editor-modal-close"
                onClick={() => setEditing(false)}
                aria-label="Close editor"
              >
                ×
              </button>
            </div>

            <form className="editor-form" onSubmit={handleSaveName}>
              <label className="editor-field">
                Nama mahasiswa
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
                  {savingName ? "Menyimpan..." : "Simpan nama"}
                </button>
              </div>
            </form>

            {data.courseResult && (
              <form className="editor-form" onSubmit={handleSaveScore}>
                <label className="editor-field">
                  Nilai akhir (0-100)
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={finalScore}
                    onChange={(event) => setFinalScore(event.target.value)}
                  />
                </label>
                <div className="editor-actions">
                  <button
                    type="submit"
                    className="login-submit"
                    disabled={savingScore}
                  >
                    {savingScore ? "Menyimpan..." : "Simpan nilai"}
                  </button>
                  <span className="save-note">
                    Huruf: {data.courseResult.letter} · GP{" "}
                    {data.courseResult.gradePoint}
                  </span>
                </div>
              </form>
            )}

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
                    onSaved={load}
                  />
                ))}

                {!data.assessments.length && <p>Belum ada assignment.</p>}
              </div>
            </div>

            <p className="editor-hint">
              Skor assignment mengubah komponen UTS/UAS/Task di mobile. Nilai
              akhir dihitung terpisah, jadi ubah kolom{" "}
              <strong>Nilai akhir</strong> di atas kalau ingin grade-nya ikut
              berubah.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
