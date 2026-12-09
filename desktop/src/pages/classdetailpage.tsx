import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Card from "../component/card";
import NotificationModal from "../component/notificationmodal";
import { api, type ClassDetail, type ClassStudent } from "../lib/api";
import {
  attendanceStatusLabel,
  attendanceStatusTone,
} from "../lib/attendance";
import { useDataRevision } from "../hooks/useDataRevision";

function studentAttendanceBadge(student: ClassStudent): string {
  if (student.recordedCount === 0) {
    return "Attendance: Not Recorded";
  }
  const latest = attendanceStatusLabel(student.latestAttendanceStatus);
  return `Attendance ${student.attendancePercent ?? 0}% · ${latest}`;
}

function studentAttendanceFooter(student: ClassStudent): string {
  if (student.totalSessions === 0) {
    return "No class meetings yet";
  }
  return `${student.presentCount}/${student.totalSessions} class meetings attended`;
}

export default function ClassDetailPage() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<ClassDetail | null>(null);
  const [error, setError] = useState("");
  const [notifyOpen, setNotifyOpen] = useState(false);
  const revision = useDataRevision();

  useEffect(() => {
    if (!classId) return;
    api
      .classDetail(classId)
      .then(setData)
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Failed to load class."
        )
      );
  }, [classId, revision]);

  if (error) {
    return (
      <div className="academic-page">
        <p className="login-error">{error}</p>
        <button
          className="academic-back-button"
          onClick={() => navigate("/classes")}
        >
          ← Back to Classes
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="academic-page">
        <p>Loading class...</p>
      </div>
    );
  }

  return (
    <div className="academic-page">
      <div className="academic-page-header">
        <div>
          <button
            className="academic-back-button"
            onClick={() => navigate("/classes")}
          >
            ← Back to Classes
          </button>

          <h1>{data.class.name}</h1>
          <p>Student list in this class.</p>
        </div>

        <div className="academic-header-actions">
          <button
            type="button"
            className="academic-edit-button secondary"
            onClick={() => setNotifyOpen(true)}
          >
            Send Notification
          </button>
        </div>
      </div>

      <div className="academic-section-heading">
        <h2>Students</h2>
        <span>{data.students.length} Students</span>
      </div>

      <div className="academic-card-list">
        {data.students.map((student) => (
          <Card
            key={student.id}
            title={student.name}
            subtitle={`NIM: ${student.nim}`}
            status={studentAttendanceBadge(student)}
            statusTone={attendanceStatusTone(student.latestAttendanceStatus)}
            grade={student.finalScore}
            footer={studentAttendanceFooter(student)}
            actionLabel="View Student"
            onAction={() =>
              navigate(`/classes/${classId}/students/${student.id}`)
            }
          />
        ))}

        {!data.students.length && <p>No students in this class.</p>}
      </div>

      <NotificationModal
        open={notifyOpen}
        classId={data.class.id}
        targetLabel={`All Students (${data.students.length}) · ${data.class.name}`}
        onClose={() => setNotifyOpen(false)}
      />
    </div>
  );
}
