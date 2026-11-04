import { useEffect, useState } from "react";
import { api } from "../../lib/api";

export function TrainerHome() {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api("/trainer/overview").then(setD); }, []);
  if (!d) return <p className="muted">Loading…</p>;
  return (
    <div>
      <h1>Trainer dashboard</h1>
      <div className="cards">
        <div className="card"><div className="muted">Upcoming paid/approved</div><div className="stat">{d.upcoming}</div></div>
        <div className="card"><div className="muted">Waiting for your approval</div><div className="stat">{d.pendingApproval}</div></div>
      </div>
    </div>
  );
}
