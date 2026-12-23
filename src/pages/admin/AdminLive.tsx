import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { LiveService } from "../../services/live.service";
import SoloAdmin from "../../components/admin/SoloAdmin";
import Spinner from "../../components/Spinner";
import ErrorMessage from "../../components/ErrorMessage";
import { CATEGORY_LABEL, formatDate, scheduleLine } from "../../lib/live";

export default function AdminLive() {
  const classesQuery = useQuery({
    queryKey: ["admin-live-classes"],
    queryFn: () => LiveService.adminList(),
  });
  const regsQuery = useQuery({
    queryKey: ["admin-live-registrations"],
    queryFn: () => LiveService.registrations(),
  });

  if (classesQuery.isPending) return <Spinner label="Loading live classes…" />;
  if (classesQuery.isError) {
    return <ErrorMessage error={classesQuery.error} onRetry={() => classesQuery.refetch()} />;
  }

  const counts = new Map<string, { seated: number; waiting: number; isNew: number }>();
  for (const r of regsQuery.data ?? []) {
    const c = counts.get(r.class_id) ?? { seated: 0, waiting: 0, isNew: 0 };
    if (r.status !== "cancelled") {
      if (r.on_waitlist) c.waiting++;
      else c.seated++;
      if (r.status === "new") c.isNew++;
    }
    counts.set(r.class_id, c);
  }

  const classes = classesQuery.data;

  return (
    <div className="page">
      <p>
        <Link to="/admin">← My Courses</Link>
      </p>
      <div className="admin-hero">
        <div>
          <p className="wizard-step">Creator Studio</p>
          <h1>Macallin Gaar ah</h1>
        </div>
        <Link to="/admin/live/new" className="btn btn-primary btn-lg">
          + New group class
        </Link>
      </div>

      <SoloAdmin />

      <h2>Group classes</h2>
      {classes.length === 0 ? (
        <div className="empty-state">
          <h3>No group classes</h3>
          <p>Optional. A group class stays hidden until you publish it.</p>
          <Link to="/admin/live/new" className="btn btn-primary">
            + New group class
          </Link>
        </div>
      ) : (
        <div className="lva-list">
          {classes.map((c) => {
            const n = counts.get(c.id) ?? { seated: 0, waiting: 0, isNew: 0 };
            return (
              <Link key={c.id} to={`/admin/live/${c.id}`} className="card lva-row">
                <div className="lva-row-main">
                  <div className="lva-badges">
                    <span className="badge badge-category">{CATEGORY_LABEL[c.category]}</span>
                    <span className={`badge ${c.is_published ? "badge-published" : "badge-draft"}`}>
                      {c.is_published ? "published" : "hidden"}
                    </span>
                    {!c.registration_open && <span className="badge badge-archived">closed</span>}
                  </div>
                  <h3>{c.title}</h3>
                  <p className="muted">
                    {c.start_date ? `Starts ${formatDate(c.start_date)}` : "No start date yet"}
                    {scheduleLine(c) ? ` · ${scheduleLine(c)}` : ""}
                  </p>
                </div>
                <div className="lva-row-stats">
                  <span>
                    <b>
                      {n.seated}/{c.seats}
                    </b>
                    seats
                  </span>
                  <span>
                    <b>{n.waiting}</b>waiting
                  </span>
                  <span className={n.isNew ? "lva-new" : ""}>
                    <b>{n.isNew}</b>new
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
