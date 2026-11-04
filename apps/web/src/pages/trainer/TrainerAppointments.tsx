import { useEffect, useState } from "react";
import { api, php } from "../../lib/api";
import { fmt } from "../../lib/time";

export function TrainerAppointments() {
  const [rows, setRows] = useState<any[]>([]);
  const [err, setErr] = useState("");
  async function load() { setRows(await api<any[]>("/trainer/appointments")); }
  useEffect(() => { load(); }, []);

  async function act(path: string) {
    try { await api(path, { method: "POST" }); load(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
  }

  return (
    <div className="grid">
      <h1>Appointments</h1>
      {err ? <div className="flash">{err}</div> : null}
      {rows.map((a) => (
        <div className="panel" key={a.id}>
          <div className="spread">
            <strong>{fmt(a.startsAt)} · {a.member.fullName || a.member.email}</strong>
            <span className="badge">{a.status}</span>
          </div>
          <p>Payment {a.payment?.status} · {php(a.payment?.amountPhp || 0)}</p>
          <div className="row">
            {a.status === "paid" ? (
              <>
                <button className="btn success" onClick={() => act(`/trainer/appointments/${a.id}/approve`)}>Approve</button>
                <button className="btn danger" onClick={() => act(`/trainer/appointments/${a.id}/reject`)}>Reject (full refund)</button>
              </>
            ) : null}
            {a.status === "approved" ? (
              <>
                <button className="btn" onClick={() => act(`/trainer/appointments/${a.id}/complete`)}>Complete</button>
                <button className="btn secondary" onClick={() => act(`/trainer/appointments/${a.id}/no-show`)}>No-show (25% refund)</button>
              </>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
