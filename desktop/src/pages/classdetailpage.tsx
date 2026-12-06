import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Card from "../component/card";
import { api, type ClassDetail } from "../lib/api";

export default function ClassDetailPage() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<ClassDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!classId) return;
    api
      .classDetail(classId)
      .then(setData)
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Gagal memuat kelas."
        )
      );
  }, [classId]);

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
        <p>Memuat kelas...</p>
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
            actionLabel="View Student"
            onAction={() =>
              navigate(`/classes/${classId}/students/${student.id}`)
            }
          />
        ))}

        {!data.students.length && <p>Belum ada mahasiswa di kelas ini.</p>}
      </div>
    </div>
  );
}
