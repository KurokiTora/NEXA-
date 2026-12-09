
import { Bell, LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { setToken } from "../lib/api";
import { useRealtimeStatus } from "../hooks/useRealtimeStatus";

const statusLabel = {
  live: "Live sync",
  polling: "Polling",
  connecting: "Connecting...",
  offline: "Offline",
} as const;

const statusHint = {
  live: "Data changes are synced directly to other devices.",
  polling: "WebSocket is blocked; data is still synced through polling.",
  connecting: "Connecting to server...",
  offline: "Not connected to server.",
} as const;

interface HeaderProps {
  title: string;
  description?: string;
}

export default function Header({
  title,
  description,
}: HeaderProps) {
  const navigate = useNavigate();
  const realtimeStatus = useRealtimeStatus();

  function handleLogout() {
    if (window.confirm("Are you sure you want to log out?")) {
      setToken(null);
      navigate("/login");
    }
  }

  return (
    <header className="app-header">
      <div>
        <h1 className="app-header-title">{title}</h1>
        {description && (
          <p className="app-header-description">
            {description}
          </p>
        )}
      </div>

      <div className="app-header-actions">
        <div
          className={`app-live-status app-live-status-${realtimeStatus}`}
          title={statusHint[realtimeStatus]}
          role="status"
          aria-live="polite"
        >
          <span className="app-live-dot" />
          <span className="app-live-label">
            {statusLabel[realtimeStatus]}
          </span>
        </div>

        <button
          type="button"
          className="app-icon-button"
          aria-label="Notifications"
        >
          <Bell size={17} />
        </button>

        <button
          type="button"
          className="app-logout-button"
          onClick={handleLogout}
        >
          <LogOut size={15} />
          Logout
        </button>
      </div>
    </header>
  );
}
