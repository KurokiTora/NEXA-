import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageState from "../component/PageState";
import { useApiData } from "../hooks/useApiData";
import {
  AuthError,
  clearSession,
  getGrading,
  previewGrading,
  saveGrading,
  type GradeWeights,
  type GradingClassInfo,
  type GradingResultRow,
  type GradingSettings,
} from "../services/lecturerApi";
import "../style/forms.css";

type WeightKey = keyof GradeWeights;

const WEIGHT_ROWS: {
  key: WeightKey;
  label: string;
  hint: string;
  exam?: "midterm" | "final";
}[] = [
  {
    key: "assignments",
    label: "Assignments",
    hint: "Average of all graded assignments",
  },
  {
    key: "attendance",
    label: "Attendance",
    hint: "Present, late and excused count as attended",
  },
  {
    key: "midterm",
    label: "Midterm Exam",
    hint: "Each class uses its own exam with this title",
    exam: "midterm",
  },
  {
    key: "finalExam",
    label: "Final Exam",
    hint: "Must be a different exam from the midterm",
    exam: "final",
  },
];

const KEYS: WeightKey[] = ["assignments", "attendance", "midterm", "finalExam"];

const sameTitle = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

function fmt(value: number | null, digits = 1) {
  return value === null ? "—" : value.toFixed(digits);
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function GradingPage() {
  const navigate = useNavigate();

  const { data, loading, error, reload } = useApiData(getGrading);

  const [weights, setWeights] = useState<Record<WeightKey, string>>({
    assignments: "",
    attendance: "",
    midterm: "",
    finalExam: "",
  });
  const [midtermTitle, setMidtermTitle] = useState("");
  const [finalTitle, setFinalTitle] = useState("");

  const [rows, setRows] = useState<GradingResultRow[]>([]);
  const [rowsSource, setRowsSource] = useState<"saved" | "preview">("saved");
  const [classFilter, setClassFilter] = useState("all");

  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");

  // Fill the form with what the backend has saved
  useEffect(() => {
    if (!data) return;

    const saved = data.settings.weights;

    setWeights({
      assignments: String(saved.assignments),
      attendance: String(saved.attendance),
      midterm: String(saved.midterm),
      finalExam: String(saved.finalExam),
    });
    setMidtermTitle(data.settings.midtermTitle ?? "");
    setFinalTitle(data.settings.finalExamTitle ?? "");
    setRows(data.results);
    setRowsSource("saved");
  }, [data]);

  const parsed = useMemo(() => {
    const values = {} as Record<WeightKey, number>;
    let valid = true;

    for (const key of KEYS) {
      const raw = weights[key].trim();
      const value = raw === "" ? NaN : Number(raw);
      values[key] = value;
      if (!Number.isFinite(value) || value < 0 || value > 100) valid = false;
    }

    const total = valid ? KEYS.reduce((sum, key) => sum + values[key], 0) : NaN;

    return { values, valid, total };
  }, [weights]);

  const totalOk = parsed.valid && Math.abs(parsed.total - 100) < 0.005;

  const currentSettings = (): GradingSettings => ({
    weights: parsed.values,
    midtermTitle: midtermTitle || null,
    finalExamTitle: finalTitle || null,
  });

  const dirty = useMemo(() => {
    if (!data) return false;
    const saved = data.settings;

    return (
      KEYS.some((key) => parsed.values[key] !== saved.weights[key]) ||
      (midtermTitle || null) !== saved.midtermTitle ||
      (finalTitle || null) !== saved.finalExamTitle
    );
  }, [data, parsed, midtermTitle, finalTitle]);

  // Midterm and Final Exam must be two different exams, so each dropdown
  // leaves out the exam already chosen in the other one.
  function examOptions(kind: "midterm" | "final") {
    if (!data) return [];

    const current = kind === "midterm" ? midtermTitle : finalTitle;
    const other = kind === "midterm" ? finalTitle : midtermTitle;

    return data.examTitles.filter(
      (title) =>
        (current !== "" && sameTitle(title, current)) ||
        other === "" ||
        !sameTitle(title, other)
    );
  }

  const notApplied = data ? data.classes.filter((c) => !c.synced).length : 0;

  function handleAuth(err: unknown): boolean {
    if (err instanceof AuthError) {
      clearSession();
      navigate("/login", { replace: true });
      return true;
    }
    return false;
  }

  async function handlePreview() {
    setBusy("preview");
    setNotice("");
    setFormError("");

    try {
      const result = await previewGrading(currentSettings());
      setRows(result.results);
      setRowsSource("preview");
    } catch (err) {
      if (handleAuth(err)) return;
      setFormError(err instanceof Error ? err.message : "Unable to preview.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSave() {
    if (!data) return;

    const question =
      dirty || notApplied > 0
        ? `Apply these settings to all ${data.classes.length} class(es)? Final scores of ${data.results.length} student(s) will be recalculated.`
        : "The settings did not change. Recalculate the final scores of all classes?";

    if (!window.confirm(question)) return;

    setBusy("save");
    setNotice("");
    setFormError("");

    try {
      const result = await saveGrading(currentSettings());

      setNotice(
        `Applied to ${result.classes.length} class(es) (${result.newVersions} new version(s)). Final scores calculated for ${result.calculated} student(s)${
          result.incomplete > 0
            ? `; ${result.incomplete} incomplete (missing scores).`
            : "."
        }`
      );
      reload();
    } catch (err) {
      if (handleAuth(err)) return;
      setFormError(err instanceof Error ? err.message : "Unable to save.");
    } finally {
      setBusy(null);
    }
  }

  function handleReset() {
    if (!data) return;

    setWeights({
      assignments: String(data.defaults.assignments),
      attendance: String(data.defaults.attendance),
      midterm: String(data.defaults.midterm),
      finalExam: String(data.defaults.finalExam),
    });
    setNotice("");
    setFormError("");
  }

  // Does this class have an exam with the chosen title?
  function examStatus(info: GradingClassInfo, title: string, weight: number) {
    if (!title) return weight > 0 ? "Not selected" : "—";
    const found = info.examTitles.find((item) => sameTitle(item, title));
    return found ?? "Not found";
  }

  const shownRows =
    classFilter === "all"
      ? rows
      : rows.filter((row) => String(row.classId) === classFilter);

  const completeRows = shownRows.filter((row) => row.complete);
  const average = completeRows.length
    ? completeRows.reduce((sum, row) => sum + (row.finalScore ?? 0), 0) /
      completeRows.length
    : null;

  return (
    <div className="academic-page">
      <div className="academic-page-header">
        <div>
          <h1>Grading Settings</h1>
          <p>One final grade formula, applied to all your classes.</p>
        </div>
      </div>

      <PageState loading={loading} error={error} onRetry={reload} className="" />

      {data && data.classes.length === 0 && (
        <section className="nx-card">
          <p className="nx-empty">You have no classes yet.</p>
        </section>
      )}

      {data && data.classes.length > 0 && (
        <>
          <section className="nx-card">
            <h2>Final grade formula</h2>
            <p className="nx-card-hint">
              Choose how much each component counts toward the final score of
              every student. The weights must add up to 100%.
            </p>
            <span className="nx-badge">
              {data.configuration
                ? `Last saved ${formatDate(data.configuration.savedAt)}${
                    notApplied > 0
                      ? ` · ${notApplied} class(es) not using these settings yet`
                      : " · applied to all classes"
                  }`
                : "Not saved yet · showing default weights"}
              {dirty ? " · unsaved changes" : ""}
            </span>

            {WEIGHT_ROWS.map((row) => {
              const options = row.exam ? examOptions(row.exam) : [];

              return (
              <div className="nx-weight-row" key={row.key}>
                <div className="nx-weight-name">
                  {row.label}
                  <span className="nx-weight-hint">{row.hint}</span>
                </div>

                <div>
                  {row.exam ? (
                    <select
                      className="nx-select"
                      aria-label={`${row.label} title`}
                      value={row.exam === "midterm" ? midtermTitle : finalTitle}
                      disabled={options.length === 0}
                      onChange={(event) =>
                        row.exam === "midterm"
                          ? setMidtermTitle(event.target.value)
                          : setFinalTitle(event.target.value)
                      }
                    >
                      <option value="">
                        {options.length === 0
                          ? `No ${row.label} available yet`
                          : "— Select exam —"}
                      </option>
                      {options.map((title) => (
                        <option key={title} value={title}>
                          {title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="nx-weight-hint">Calculated automatically</span>
                  )}
                </div>

                <div className="nx-percent-field">
                  <input
                    type="number"
                    className="nx-input"
                    aria-label={`${row.label} weight`}
                    min={0}
                    max={100}
                    step={0.5}
                    value={weights[row.key]}
                    onChange={(event) =>
                      setWeights((previous) => ({
                        ...previous,
                        [row.key]: event.target.value,
                      }))
                    }
                  />
                  <span>%</span>
                </div>
              </div>
              );
            })}

            <div className={`nx-total ${totalOk ? "ok" : "bad"}`}>
              <span>Total weight</span>
              <span>
                {parsed.valid ? `${Math.round(parsed.total * 100) / 100}%` : "—"}
                {totalOk ? " ✓" : " (must be 100%)"}
              </span>
            </div>

            {formError && <p className="nx-alert nx-alert-error">{formError}</p>}
            {notice && <p className="nx-alert nx-alert-success">{notice}</p>}

            <div className="nx-actions">
              <button
                type="button"
                className="nx-btn nx-btn-secondary"
                onClick={handleReset}
                disabled={busy !== null}
              >
                Reset to default
              </button>
              <button
                type="button"
                className="nx-btn nx-btn-secondary"
                onClick={handlePreview}
                disabled={!totalOk || busy !== null}
              >
                {busy === "preview" ? "Calculating..." : "Preview impact"}
              </button>
              <button
                type="button"
                className="nx-btn nx-btn-primary"
                onClick={handleSave}
                disabled={!totalOk || busy !== null}
              >
                {busy === "save" ? "Saving..." : "Save & apply to all classes"}
              </button>
            </div>
          </section>

          <section className="nx-card">
            <h2>Classes</h2>
            <p className="nx-card-hint">
              The exam titles you chose are matched to each class. A class
              without an exam of that title cannot get a final score.
            </p>

            <div className="nx-table-wrap">
              <table className="nx-table nx-table-left">
                <thead>
                  <tr>
                    <th>CLASS</th>
                    <th>STUDENTS</th>
                    <th>MIDTERM EXAM</th>
                    <th>FINAL EXAM</th>
                    <th>SETTINGS</th>
                  </tr>
                </thead>
                <tbody>
                  {data.classes.map((info) => {
                    const mid = examStatus(info, midtermTitle, parsed.values.midterm);
                    const fin = examStatus(info, finalTitle, parsed.values.finalExam);
                    const bad = (text: string) =>
                      text === "Not found" || text === "Not selected";

                    return (
                      <tr key={info.id}>
                        <td>
                          <strong>{info.classCode}</strong>
                          <span className="nx-student-nim">{info.courseName}</span>
                        </td>
                        <td>{info.studentCount}</td>
                        <td className={bad(mid) ? "nx-status-missing" : undefined}>
                          {mid}
                        </td>
                        <td className={bad(fin) ? "nx-status-missing" : undefined}>
                          {fin}
                        </td>
                        <td>
                          {info.synced ? (
                            <span className="nx-status-ok">
                              Applied (version {info.version})
                            </span>
                          ) : (
                            <span className="nx-status-warn">Not applied yet</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="nx-card">
            <h2>
              {rowsSource === "preview"
                ? "Preview (not saved yet)"
                : "Student results"}
            </h2>
            <p className="nx-card-hint">
              {rowsSource === "preview"
                ? "This is how the final scores would look with the settings above. Nothing is saved until you press Save & apply."
                : "Final scores with the saved settings. A student is incomplete when a component with a weight above 0 has no data yet."}
            </p>

            <div className="nx-filter">
              <label htmlFor="class-filter">Class</label>
              <select
                id="class-filter"
                className="nx-select"
                value={classFilter}
                onChange={(event) => setClassFilter(event.target.value)}
              >
                <option value="all">All classes</option>
                {data.classes.map((info) => (
                  <option key={info.id} value={String(info.id)}>
                    {info.classCode}
                  </option>
                ))}
              </select>
            </div>

            <div className="nx-stats">
              <div className="nx-stat">
                <span>Students</span>
                <strong>{shownRows.length}</strong>
              </div>
              <div className="nx-stat">
                <span>Complete</span>
                <strong>{completeRows.length}</strong>
              </div>
              <div className="nx-stat">
                <span>Incomplete</span>
                <strong>{shownRows.length - completeRows.length}</strong>
              </div>
              <div className="nx-stat">
                <span>Average</span>
                <strong>{fmt(average, 2)}</strong>
              </div>
            </div>

            {shownRows.length === 0 ? (
              <p className="nx-empty">No students to show.</p>
            ) : (
              <div className="nx-table-wrap">
                <table className="nx-table">
                  <thead>
                    <tr>
                      <th>STUDENT</th>
                      <th>CLASS</th>
                      <th>ASSIGNMENTS</th>
                      <th>ATTENDANCE</th>
                      <th>MIDTERM</th>
                      <th>FINAL EXAM</th>
                      <th>FINAL SCORE</th>
                      <th>GRADE</th>
                      <th>STATUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownRows.map((row) => (
                      <tr key={`${row.classId}-${row.studentId}`}>
                        <td>
                          {row.fullName}
                          <span className="nx-student-nim">
                            {row.studentNumber}
                          </span>
                        </td>
                        <td>{row.classCode}</td>
                        <td>{fmt(row.assignments)}</td>
                        <td>{fmt(row.attendance)}</td>
                        <td>{fmt(row.midterm)}</td>
                        <td>{fmt(row.finalExam)}</td>
                        <td>
                          <strong>{fmt(row.finalScore, 2)}</strong>
                        </td>
                        <td>
                          {row.letter ? (
                            <span className="nx-pill">{row.letter}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          {row.complete ? (
                            <span className="nx-status-ok">Complete</span>
                          ) : (
                            <span className="nx-status-missing">
                              Missing: {row.missing.join(", ")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="nx-scale">
              Grade scale:{" "}
              {data.gradeScale
                .map((item) => `${item.letter} ≥ ${item.minScore}`)
                .join(" · ")}
            </p>
          </section>
        </>
      )}
    </div>
  );
}