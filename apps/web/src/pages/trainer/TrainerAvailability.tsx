import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { fmt } from "../../lib/time";

export function TrainerAvailability() {
  const [rows, setRows] = useState<any[]>([]);
  const [startsAt, setStarts] = useState("");
  const [endsAt, setEnds] = useState("");
  const [err, setErr] = useState("");
  async function load() { setRows(await api<any[]>("/trainer/availability")); }
  useEffect(() => { load(); }, []);
  return (
    <div className="grid">
      <h1>Availability</h1>
      <p className="muted">Add windows in Asia/Manila local time. Members can book 60-minute slots inside these windows.</p>
      {err ? <div className="flash">{err}</div> : null}
      <div className="panel row">
        <label className="field"><span>Starts</span><input type="datetime-local" value={startsAt} onChange={(e) => setStarts(e.target.value)} /></label>
        <label className="field"><span>Ends</span><input type="datetime-local" value={endsAt} onChange={(e) => setEnds(e.target.value)} /></label>
        <button className="btn" onClick={async () => {
          try {
            await api("/trainer/availability", { method: "POST", body: JSON.stringify({ startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() }) });
            setStarts(""); setEnds(""); load();
          } catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
        }}>Add window</button>
      </div>
      {rows.map((w) => (
        <div className="slot" key={w.id}>
          <div>{fmt(w.startsAt)} – {fmt(w.endsAt)}</div>
          <button className="btn danger" onClick={async () => { await api(`/trainer/availability/${w.id}`, { method: "DELETE" }); load(); }}>Remove</button>
        </div>
      ))}
    </div>
  );
}
