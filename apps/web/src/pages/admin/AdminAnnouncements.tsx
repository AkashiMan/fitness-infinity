import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { fmt } from "../../lib/time";

export function AdminAnnouncements() {
  const [rows, setRows] = useState<any[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  async function load() { setRows(await api<any[]>("/admin/announcements")); }
  useEffect(() => { load(); }, []);
  return (
    <div className="grid">
      <h1>Announcements</h1>
      <div className="panel">
        <label className="field"><span>Title</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>Body</span><textarea value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <button className="btn" onClick={async () => {
          await api("/admin/announcements", { method: "POST", body: JSON.stringify({ title, body }) });
          setTitle(""); setBody(""); load();
        }}>Publish</button>
      </div>
      {rows.map((a) => (
        <div className="card" key={a.id}>
          <h3>{a.title}</h3>
          <p>{a.body}</p>
          <div className="muted">{fmt(a.createdAt)}</div>
        </div>
      ))}
    </div>
  );
}
