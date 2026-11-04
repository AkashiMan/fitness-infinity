import { useEffect, useState } from "react";
import { api } from "../../lib/api";

export function AdminHome() {
  const [d, setD] = useState<any>(null);
  useEffect(() => {
    api("/admin/dashboard").then(setD).catch(() => setD(null));
  }, []);
  if (!d) return <p className="muted">Loading dashboard…</p>;
  return (
    <div>
      <h1>Admin dashboard</h1>
      <div className="cards">
        <div className="card"><div className="muted">Members</div><div className="stat">{d.members}</div></div>
        <div className="card"><div className="muted">Active trainers</div><div className="stat">{d.trainers}</div></div>
        <div className="card"><div className="muted">Payments verifying</div><div className="stat">{d.verifying}</div></div>
        <div className="card"><div className="muted">Refunds queued</div><div className="stat">{d.queuedRefunds}</div></div>
        <div className="card"><div className="muted">Upcoming sessions</div><div className="stat">{d.upcoming}</div></div>
      </div>
    </div>
  );
}
