import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { api, type Dashboard } from "../lib/api";
import { useDataRevision } from "../hooks/useDataRevision";
import "../style/dashboard.css";

export default function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const revision = useDataRevision();

  useEffect(() => {
    api
      .dashboard()
      .then(setData)
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Failed to load dashboard."
        )
      );
  }, [revision]);

  if (error) {
    return (
      <div className="dashboard-page">
        <p className="login-error">{error}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="dashboard-page">
        <p>Loading dashboard...</p>
      </div>
    );
  }

  const statistics = [
    {
      title: "Attendant",
      value: `${data.stats.attendancePercent}%`,
      type: "attendance",
    },
    {
      title: "Student",
      value: String(data.stats.studentCount),
      suffix: "Person",
      type: "student",
    },
    {
      title: "Average Grade",
      value: String(data.stats.averageGrade),
      prefix: "Total",
      type: "grade",
    },
  ];

  return (
    <div className="dashboard-page">

      {/* STATISTICS */}
      <section className="dashboard-summary">
        {statistics.map((item) => (
          <div
            key={item.type}
            className={`summary-card summary-${item.type}`}
          >
            <h4>{item.title}</h4>

            <div className="summary-value">
              {item.prefix && (
                <span className="summary-prefix">
                  {item.prefix}
                </span>
              )}

              <strong>{item.value}</strong>

              {item.suffix && (
                <span className="summary-suffix">
                  {item.suffix}
                </span>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* LECTURER PROFILE */}
      <section className="lecturer-profile">
        <div className="lecturer-avatar">
          <UserRound size={48} strokeWidth={1.5} />
        </div>

        <h3>{data.lecturer.name}</h3>

        <span className="lecturer-id">
          {data.lecturer.lecturerId}
        </span>
      </section>

      {/* LECTURER SCHEDULE */}
      <section className="lecturer-schedule">
        <div className="lecturer-schedule-header">
          Lecturer Schedule
        </div>

        <div className="lecturer-table-wrapper">
          <table className="lecturer-table">
            <tbody>
              {data.classes.map((item) => (
                <tr key={item.id}>
                  <td>{item.courseCode}</td>
                  <td>{item.code}</td>
                  <td>{item.students} Students</td>
                  <td>{item.credits} Credits</td>
                </tr>
              ))}

              {!data.classes.length && (
                <tr>
                  <td colSpan={4}>No classes available for this lecturer account.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

    </div>
  );
}
