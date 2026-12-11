import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import PageState from "../component/PageState";
import { useApiData } from "../hooks/useApiData";
import {
  AuthError,
  addStudentFeedback,
  clearSession,
  getStudentFeedback,
  type FeedbackEntry,
} from "../services/lecturerApi";
import "../style/forms.css";

const MAX_TITLE = 150;
const MAX_BODY = 2000;

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LecturerFeedbackPage() {
  const { classId = "", studentId = "" } = useParams();
  const navigate = useNavigate();

  const { data, loading, error, reload } = useApiData(
    () => getStudentFeedback(classId, studentId),
    [classId, studentId]
  );

  const [entries, setEntries] = useState<FeedbackEntry[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (data) setEntries(data.feedback);
  }, [data]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!title.trim() || !body.trim()) {
      setSaveError("Please fill in both the title and the feedback.");
      return;
    }

    setSaving(true);
    setSaved(false);
    setSaveError("");

    try {
      const created = await addStudentFeedback(classId, studentId, {
        title: title.trim(),
        body: body.trim(),
      });

      setEntries((previous) => [created, ...previous]);
      setTitle("");
      setBody("");
      setSaved(true);
    } catch (err) {
      if (err instanceof AuthError) {
        clearSession();
        navigate("/login", { replace: true });
        return;
      }
      setSaveError(
        err instanceof Error ? err.message : "Unable to save feedback."
      );
    } finally {
      setSaving(false);
    }
  }

  const student = data?.student;

  return (
    <div className="academic-page">
      <div className="academic-page-header">
        <div>
          <button
            type="button"
            className="academic-back-button"
            onClick={() => navigate(`/classes/${classId}/students/${studentId}`)}
          >
            ← Back to Student
          </button>

          <h1>Feedback for {student?.fullName ?? "Student"}</h1>
          <p>
            {student
              ? `NIM: ${student.studentNumber} · ${data?.classCode} · ${data?.courseName}`
              : ""}
          </p>
        </div>
      </div>

      <PageState loading={loading} error={error} onRetry={reload} className="" />

      {data && (
        <>
          <section className="nx-card">
            <h2>New feedback</h2>
            <p className="nx-card-hint">
              The student will see this feedback with its title.
            </p>

            <form onSubmit={handleSubmit}>
              <div className="nx-field">
                <label htmlFor="feedback-title">Title</label>
                <input
                  id="feedback-title"
                  className="nx-input"
                  maxLength={MAX_TITLE}
                  value={title}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    setSaved(false);
                    setSaveError("");
                  }}
                  placeholder="e.g. Midterm progress"
                />
              </div>

              <div className="nx-field">
                <label htmlFor="feedback-body">Feedback</label>
                <textarea
                  id="feedback-body"
                  className="nx-textarea"
                  maxLength={MAX_BODY}
                  value={body}
                  onChange={(event) => {
                    setBody(event.target.value);
                    setSaved(false);
                    setSaveError("");
                  }}
                  placeholder="Write your feedback for this student..."
                />
                <span className="nx-counter">
                  {body.length}/{MAX_BODY}
                </span>
              </div>

              {saved && (
                <p className="nx-alert nx-alert-success">
                  Feedback saved successfully.
                </p>
              )}
              {saveError && (
                <p className="nx-alert nx-alert-error">{saveError}</p>
              )}

              <div className="nx-actions">
                <button
                  type="submit"
                  className="nx-btn nx-btn-primary"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save feedback"}
                </button>
              </div>
            </form>
          </section>

          <section className="nx-card">
            <h2>Feedback history</h2>
            <p className="nx-card-hint">
              Feedback you have given to this student in this class.
            </p>

            {entries.length === 0 ? (
              <p className="nx-empty">No feedback yet.</p>
            ) : (
              entries.map((entry) => (
                <article className="nx-feedback-item" key={entry.id}>
                  <h3>{entry.title}</h3>
                  <p className="nx-feedback-date">
                    {formatDateTime(entry.createdAt)}
                  </p>
                  <p className="nx-feedback-body">{entry.body}</p>
                </article>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}