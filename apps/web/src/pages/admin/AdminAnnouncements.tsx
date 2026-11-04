import { useEffect, useState } from "react";
import { api, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, useConfirm } from "../../components/ui";

export function AdminAnnouncements() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/admin/announcements") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/announcements") !== undefined);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const confirmAction = useConfirm();
  async function load() {
    setRows(await api<any[]>("/admin/announcements"));
    setReady(true);
  }
  useEffect(() => { load(); }, []);
  return (
    <div className="page-shell">
      <PageHeader title="Announcements" description="Published notes show on the member home." />
      <SectionCard title="New announcement">
        <label className="field"><span>Title</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>Body</span><textarea value={body} onChange={(e) => setBody(e.target.value)} /></label>
        <button className="btn" onClick={() => confirmAction({
          title: "Publish announcement",
          message: "Are you sure you want to publish this announcement?",
          confirmLabel: "Publish",
          tone: "primary",
          success: "Announcement published",
          run: async () => {
            await api("/admin/announcements", { method: "POST", body: JSON.stringify({ title, body }) });
            setTitle(""); setBody(""); await load();
          },
        })}>Publish</button>
      </SectionCard>
      <SectionCard title="Published">
        {!ready ? <SkeletonList rows={3} /> : rows.length === 0 ? (
          <EmptyState title="No announcements" description="Write the first note for members." />
        ) : (
          <div className="list-stack">
            {rows.map((a) => (
              <article className="list-row" key={a.id} style={{ alignItems: "flex-start" }}>
                <div>
                  <strong>{a.title}</strong>
                  <p>{a.body}</p>
                  <div className="muted">{fmt(a.createdAt)}</div>
                </div>
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
