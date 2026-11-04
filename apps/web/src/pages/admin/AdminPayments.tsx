import { useEffect, useState } from "react";
import { api, php } from "../../lib/api";
import { fmt } from "../../lib/time";

export function AdminPayments() {
  const [rows, setRows] = useState<any[]>([]);
  const [err, setErr] = useState("");
  async function load() {
    setRows(await api<any[]>("/admin/payments"));
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  return (
    <div>
      <h1>Payments & refunds</h1>
      {err ? <div className="flash">{err}</div> : null}
      <div className="panel">
        <table>
          <thead>
            <tr><th>Member</th><th>Session</th><th>Amount</th><th>Status</th><th>Reference</th><th>Refund</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>{p.member.fullName || p.member.email}</td>
                <td>{fmt(p.appointment.startsAt)}</td>
                <td>{php(p.amountPhp)}</td>
                <td><span className={`badge ${p.status === "verified" ? "ok" : p.status === "rejected" || p.status === "expired" ? "bad" : "warn"}`}>{p.status}</span></td>
                <td>{p.reference || "—"}</td>
                <td>
                  {p.refund ? (
                    <span>
                      {php(p.refund.amountPhp)} {p.refund.status}
                      {p.refund.status === "queued" ? (
                        <button className="btn" style={{ marginLeft: 8 }} onClick={async () => { await api(`/admin/refunds/${p.refund.id}/sent`, { method: "POST" }); load(); }}>Mark sent</button>
                      ) : null}
                    </span>
                  ) : "—"}
                </td>
                <td className="row">
                  {p.status === "verifying" ? (
                    <>
                      <button className="btn success" onClick={async () => { await api(`/admin/payments/${p.id}/verify`, { method: "POST" }); load(); }}>Verify</button>
                      <button className="btn danger" onClick={async () => { await api(`/admin/payments/${p.id}/reject`, { method: "POST", body: JSON.stringify({ reason: "Rejected" }) }); load(); }}>Reject</button>
                    </>
                  ) : p.status === "verified" ? (
                    <button className="btn danger" onClick={async () => { await api(`/admin/payments/${p.id}/reject`, { method: "POST", body: JSON.stringify({ reason: "Rejected after verification" }) }); load(); }}>Reject</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
