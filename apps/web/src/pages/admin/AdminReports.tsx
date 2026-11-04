import { useEffect, useState } from "react";
import { api, php } from "../../lib/api";

export function AdminReports() {
  const [r, setR] = useState<any>(null);
  useEffect(() => { api("/admin/reports").then(setR); }, []);
  if (!r) return <p className="muted">Loading reports…</p>;
  return (
    <div>
      <h1>Reports</h1>
      <div className="cards">
        <div className="card"><div className="muted">Verified payments</div><div className="stat">{r.verifiedPayments}</div></div>
        <div className="card"><div className="muted">Revenue</div><div className="stat">{php(r.revenuePhp)}</div></div>
        <div className="card"><div className="muted">Refunds queued</div><div className="stat">{php(r.refundsQueuedPhp)}</div></div>
        <div className="card"><div className="muted">Refunds sent</div><div className="stat">{php(r.refundsSentPhp)}</div></div>
      </div>
      <div className="panel" style={{ marginTop: 16 }}>
        <h3>Appointments by status</h3>
        <ul>
          {r.appointments.map((a: any) => (
            <li key={a.status}>{a.status}: {a._count}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
