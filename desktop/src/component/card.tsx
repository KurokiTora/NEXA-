
export type CardStatusTone = "success" | "warning" | "info" | "danger" | "neutral";

interface CardProps {
  title: string;
  subtitle?: string;
  status?: string;
  statusTone?: CardStatusTone;
  grade?: number | null;
  footer?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function Card({
  title,
  subtitle,
  status,
  statusTone,
  grade,
  footer,
  actionLabel,
  onAction,
}: CardProps) {
  const toneClass =
    statusTone ?? (status === "Completed" ? "completed" : "not-completed");

  return (
    <div className="academic-card">
      <div className="academic-card-content">
        <div className="academic-card-main">
          <div className="academic-card-title-row">
            <h3>{title}</h3>
            {status && (
              <span className={`academic-status ${toneClass}`}>
                {status}
              </span>
            )}
          </div>

          {subtitle && (
            <p className="academic-card-subtitle">{subtitle}</p>
          )}
        </div>

        {grade !== undefined && (
          <div className="academic-card-grade">
            <span>Grade</span>
            <strong>{grade ?? "—"}</strong>
          </div>
        )}
      </div>

      {footer && (
        <p className="academic-card-footer">{footer}</p>
      )}

      {actionLabel && (
        <div className="academic-card-action">
          <button onClick={onAction}>{actionLabel}</button>
        </div>
      )}
    </div>
  );
}
