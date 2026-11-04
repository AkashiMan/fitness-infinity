import { useEffect, useState } from "react";
import { api, php } from "../../lib/api";
import { fmt } from "../../lib/time";

export function MemberBookings() {
  const [rows, setRows] = useState<any[]>([]);
  const [qr, setQr] = useState<string | null>(null);
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");

  async function load() {
    setRows(await api<any[]>("/member/appointments"));
    const o = await api<any>("/member/overview");
    setQr(o.qrUrl);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  return (
    <div className="grid">
      <h1>My bookings</h1>
      {err ? <div className="flash">{err}</div> : null}
      {qr ? <img className="qr" src={qr} alt="Pay via QR" /> : null}
      {rows.map((a) => (
        <div className="panel" key={a.id}>
          <div className="spread">
            <strong>{fmt(a.startsAt)} · {a.trainer.profile.fullName || a.trainer.profile.email}</strong>
            <span className="badge warn">{a.status}</span>
          </div>
          <p>Payment {a.payment?.status} · {php(a.payment?.amountPhp || 0)} {a.payment?.reference ? `· ref ${a.payment.reference}` : ""}</p>
          {a.payment?.refund ? <p>Refund {php(a.payment.refund.amountPhp)} {a.payment.refund.status}</p> : null}
          {a.status === "awaiting_payment" ? (
            <div className="row">
              <input placeholder="Transaction reference" value={refs[a.id] || ""} onChange={(e) => setRefs({ ...refs, [a.id]: e.target.value })} />
              <button className="btn" onClick={async () => {
                try {
                  await api(`/member/appointments/${a.id}/reference`, { method: "POST", body: JSON.stringify({ reference: refs[a.id] }) });
                  load();
                } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
              }}>Submit reference</button>
            </div>
          ) : null}
          {["awaiting_payment", "verifying", "paid", "approved"].includes(a.status) ? (
            <button className="btn secondary" onClick={async () => {
              try { await api(`/member/appointments/${a.id}/cancel`, { method: "POST" }); load(); }
              catch (e) { setErr(e instanceof Error ? e.message : "Cancel failed"); }
            }}>Cancel</button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
