import { useEffect, useMemo, useState } from "react";
import { Search, MessageSquare, ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, type FeedbackItem } from "../lib/api";
import { useDataRevision } from "../hooks/useDataRevision";

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

type FeedbackStatus = "New" | "Reviewed" | "Resolved";

function statusFor(item: FeedbackItem): FeedbackStatus {
  if (!item.updatedAt) return "New";
  const time = new Date(item.updatedAt).getTime();
  if (Number.isNaN(time)) return "New";
  return Date.now() - time <= 7 * 24 * 60 * 60 * 1000
    ? "New"
    : "Reviewed";
}

export default function StudentFeedbackPage() {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const revision = useDataRevision();

  useEffect(() => {
    api
      .feedback()
      .then(setItems)
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Failed to load feedback."
        )
      )
      .finally(() => setLoading(false));
  }, [revision]);

  const filteredFeedback = useMemo(() => {
    const needle = search.toLowerCase();
    return items.filter((item) => {
      const matchesSearch = [
        item.studentName,
        item.nim,
        item.courseName,
        item.assessmentTitle,
        item.feedback,
      ].some((value) => value.toLowerCase().includes(needle));

      const matchesStatus =
        filter === "All" || statusFor(item) === filter;
      return matchesSearch && matchesStatus;
    });
  }, [items, search, filter]);

  const selected = items.find((item) => item.id === selectedId);

  return (
    <div className="page-container">
      <section>
        <p className="section-eyebrow">STUDENT EXPERIENCE</p>
        <h2 className="page-title">Student Feedback</h2>
        <p className="page-description">
          Review student opinions and identify opportunities to improve learning.
        </p>
      </section>

      <section className="feedback-summary">
        <article className="panel feedback-summary-card">
          <MessageSquare size={20} />
          <div>
            <p>Total Feedback</p>
            <h3>{items.length}</h3>
          </div>
        </article>
        <article className="panel feedback-summary-card">
          <MessageSquare size={20} />
          <div>
            <p>New Feedback</p>
            <h3>{items.filter((item) => statusFor(item) === "New").length}</h3>
          </div>
        </article>
        <article className="panel feedback-summary-card">
          <MessageSquare size={20} />
          <div>
            <p>Resolved</p>
            <h3>{items.filter((item) => statusFor(item) === "Resolved").length}</h3>
          </div>
        </article>
      </section>

      <section className="panel feedback-panel">
        <div className="feedback-toolbar">
          <div>
            <h3>All Feedback</h3>
            <p>Student comments and suggestions</p>
          </div>

          <div className="feedback-controls">
            <label className="classes-search">
              <Search size={16} />
              <input
                type="search"
                placeholder="Search feedback..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>

            <select
              className="classes-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              aria-label="Filter feedback status"
            >
              <option value="All">All Status</option>
              <option value="New">New</option>
              <option value="Reviewed">Reviewed</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>
        </div>

        {error && <p className="login-error">{error}</p>}
        {loading && <p>Loading feedback...</p>}

        <div className="feedback-list">
          {filteredFeedback.map((item) => {
            const status = statusFor(item);
            return (
              <article className="feedback-item" key={item.id}>
                <div className="feedback-avatar">
                  {item.studentName
                    .split(" ")
                    .map((part) => part[0])
                    .join("")}
                </div>

                <div className="feedback-content">
                  <div className="feedback-item-heading">
                    <h4>{item.studentName}</h4>
                    <span
                      className={`feedback-status feedback-status-${status.toLowerCase()}`}
                    >
                      {status}
                    </span>
                  </div>
                  <p className="feedback-subject">
                    {item.courseName} · {formatDate(item.updatedAt)}
                  </p>
                  <p className="feedback-message">{item.feedback}</p>
                  <div className="feedback-actions">
                    <button
                      type="button"
                      className="detail-link-button"
                      onClick={() => setSelectedId(item.id)}
                    >
                      Read feedback <ArrowRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="detail-link-button"
                      onClick={() =>
                        navigate(
                          `/classes/${item.classId}/students/${item.studentId}`
                        )
                      }
                    >
                      View student
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {!loading && !error && filteredFeedback.length === 0 && (
            <p className="feedback-empty">No feedback matches your search.</p>
          )}
        </div>
      </section>

      {selected && (
        <div
          className="feedback-modal-backdrop"
          onClick={() => setSelectedId(null)}
        >
          <section
            className="feedback-modal panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="detail-panel-heading">
              <div>
                <p className="section-eyebrow">FEEDBACK DETAILS</p>
                <h3 id="feedback-modal-title">{selected.courseName}</h3>
              </div>
              <button
                type="button"
                className="feedback-close-button"
                onClick={() => setSelectedId(null)}
                aria-label="Close feedback"
              >
                ×
              </button>
            </div>

            <p className="feedback-modal-student">
              {selected.studentName} · {formatDate(selected.updatedAt)}
            </p>
            <p className="feedback-modal-message">{selected.feedback}</p>

            <button
              type="button"
              className="classes-add-button"
              onClick={() => setSelectedId(null)}
            >
              Close
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
