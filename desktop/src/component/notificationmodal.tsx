import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import "../style/editor.css";

interface NotificationModalProps {
  open: boolean;
  classId: number;
  enrollmentId?: number;
  targetLabel: string;
  onClose: () => void;
  onSent?: (summary: string) => void;
}

const PRESETS = [
  {
    label: "Grade Update",
    title: "Grade Updated",
    body: "Your assignment, exam, or final grade has been updated. Please check the grade details in the app.",
  },
  {
    label: "Attendance Update",
    title: "Attendance Updated",
    body: "Your attendance record has been updated by the lecturer. Please check your attendance history.",
  },
  {
    label: "Assignment Reminder",
    title: "Assignment Submission Reminder",
    body: "Please review the assignment requirements and submission deadline for this class.",
  },
];

export default function NotificationModal({
  open,
  classId,
  enrollmentId,
  targetLabel,
  onClose,
  onSent,
}: NotificationModalProps) {
  const [title, setTitle] = useState(PRESETS[0].title);
  const [body, setBody] = useState(PRESETS[0].body);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState("");

  if (!open) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setNote("");
    try {
      const res = await api.sendNotification(classId, {
        ...(enrollmentId ? { enrollmentId } : {}),
        title: title.trim(),
        body: body.trim(),
      });
      const message = `Notification sent to ${res.sentCount} students.`;
      setNote(message);
      onSent?.(message);
    } catch (error) {
      setNote(
        error instanceof Error ? error.message : "Failed to send notification."
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="editor-modal-backdrop" onClick={onClose}>
      <section
        className="editor-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notify-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="editor-modal-heading">
          <div>
            <p className="section-eyebrow">MOBILE NOTIFICATION</p>
            <h3 id="notify-modal-title">Send Notification</h3>
            <p className="editor-modal-subtitle">Target: {targetLabel}</p>
          </div>
          <button
            type="button"
            className="editor-modal-close"
            onClick={onClose}
            aria-label="Close notification dialog"
          >
            ×
          </button>
        </div>

        <div className="notify-presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="notify-preset-chip"
              onClick={() => {
                setTitle(preset.title);
                setBody(preset.body);
                setNote("");
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form className="editor-form" onSubmit={handleSubmit}>
          <label className="editor-field editor-field-wide">
            Notification title
            <input
              value={title}
              maxLength={150}
              required
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>

          <label className="editor-field editor-field-wide">
            Message
            <textarea
              rows={3}
              value={body}
              required
              onChange={(event) => setBody(event.target.value)}
            />
          </label>

          <div className="editor-actions">
            <button type="submit" className="login-submit" disabled={sending}>
              {sending ? "Sending..." : "Send to Mobile"}
            </button>
            {note && <span className="save-note">{note}</span>}
          </div>
        </form>

        <p className="editor-hint">
          The notification will be synced immediately to the students' mobile app
          in real time and appear as a system notification.
        </p>
      </section>
    </div>
  );
}
