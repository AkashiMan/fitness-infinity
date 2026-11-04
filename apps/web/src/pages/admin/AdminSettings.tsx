import { useEffect, useState } from "react";
import { api, php } from "../../lib/api";

export function AdminSettings() {
  const [fee, setFee] = useState("500");
  const [qrUrl, setQr] = useState<string | null>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [msg, setMsg] = useState("");

  async function load() {
    const s = await api<any>("/admin/settings");
    setFee(String(s.sessionFeePhp));
    setQr(s.qrUrl);
    setPlans(await api<any[]>("/admin/plans"));
  }
  useEffect(() => { load(); }, []);

  return (
    <div className="grid">
      <h1>Training settings</h1>
      {msg ? <div className="okmsg">{msg}</div> : null}
      <div className="panel">
        <h3>Session fee</h3>
        <p className="muted">Manual QR transfer. Current amount billed per booked session: {php(fee)}</p>
        <label className="field"><span>PHP</span><input type="number" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
        <button className="btn" onClick={async () => {
          await api("/admin/settings", { method: "PATCH", body: JSON.stringify({ sessionFeePhp: Number(fee) }) });
          setMsg("Fee saved");
        }}>Save fee</button>
      </div>
      <div className="panel">
        <h3>Payment QR</h3>
        {qrUrl ? <img className="qr" src={qrUrl} alt="Gym payment QR" /> : <p className="muted">No QR uploaded yet.</p>}
        <input type="file" accept="image/*" onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const body = new FormData();
          body.append("file", file);
          const { data } = await (await import("../../lib/supabase")).supabase.auth.getSession();
          const res = await fetch("/api/admin/settings/qr", {
            method: "POST",
            headers: { Authorization: `Bearer ${data.session?.access_token}` },
            body,
          });
          const json = await res.json();
          setQr(json.qrUrl);
          setMsg("QR uploaded");
        }} />
      </div>
      <div className="panel">
        <h3>Membership plans</h3>
        <ul>
          {plans.map((p) => (
            <li key={p.id}>{p.name} · {p.durationDays} days · {php(p.pricePhp)}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
