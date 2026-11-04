import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, php } from "../../lib/api";
import { fmt } from "../../lib/time";

export function MemberHome() {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api("/member/overview").then(setD); }, []);
  if (!d) return <p className="muted">Loading…</p>;
  const m = d.membership;
  return (
    <div className="grid">
      <h1>Member dashboard</h1>
      <div className="card">
        <h3>Membership</h3>
        {m ? (
          <p>{m.plan.name} · {m.status} · {fmt(m.startsAt, "MMM d")} – {fmt(m.endsAt, "MMM d, yyyy")}</p>
        ) : (
          <p className="muted">No membership on file. Ask the gym to assign a plan before you can book.</p>
        )}
        <p>Session fee: {php(d.sessionFeePhp)}</p>
        {d.canBook ? <Link className="btn" to="/member/calendar">Book a trainer</Link> : null}
      </div>
      <div className="card">
        <h3>Payment QR</h3>
        {d.qrUrl ? <img className="qr" src={d.qrUrl} alt="Pay via QR" /> : <p className="muted">The gym has not uploaded a QR yet.</p>}
      </div>
      <div className="card">
        <h3>Announcements</h3>
        {d.announcements.map((a: any) => (
          <div key={a.id}><strong>{a.title}</strong><p>{a.body}</p></div>
        ))}
      </div>
    </div>
  );
}
