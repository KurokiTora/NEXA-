import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Card from "../component/card";
import { api, type ClassSummary } from "../lib/api";
import { useDataRevision } from "../hooks/useDataRevision";

export default function ClassPage() {
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const revision = useDataRevision();

  useEffect(() => {
    api
      .classes()
      .then(setClasses)
      .catch((requestError) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Failed to load classes."
        )
      )
      .finally(() => setLoading(false));
  }, [revision]);

  return (
    <div className="academic-page">
      <div className="academic-page-header">
        <div>
          <h1>Classes</h1>
          <p>Manage and monitor your classes.</p>
        </div>
      </div>

      {error && <p className="login-error">{error}</p>}
      {loading && <p>Loading classes...</p>}

      <div className="academic-card-list">
        {classes.map((item) => (
          <Card
            key={item.id}
            title={item.name}
            subtitle={item.code}
            footer={`${item.students} Students`}
            actionLabel="View Class"
            onAction={() => navigate(`/classes/${item.id}`)}
          />
        ))}

        {!loading && !error && !classes.length && (
          <p>No classes available for this lecturer account.</p>
        )}
      </div>
    </div>
  );
}
