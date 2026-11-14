import { useEffect, useState } from "react";
import { api, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonTable, useConfirm } from "../../components/ui";

export function AdminTrainers() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/admin/trainers") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/trainers") !== undefined);
  const confirmAction = useConfirm();
  useEffect(() => {
    api<any[]>("/admin/trainers").then((data) => { setRows(data); setReady(true); }).catch(() => setReady(true));
  }, []);
  return (
    <div className="page-shell page-fill">
      <PageHeader title="Trainers" description="Update a trainer bio or mark them inactive so members cannot book them." />
      <SectionCard title="Trainer roster">
        {!ready ? <SkeletonTable rows={5} cols={4} /> : rows.length === 0 ? (
          <EmptyState title="No trainers yet" description="Promote a member to trainer and a trainer profile is created automatically." />
        ) : (
          <div className="data-scroll">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Bio</th><th>Active</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td>{t.profile.fullName || "—"}</td>
                  <td>{t.profile.email}</td>
                  <td>
                    <input
                      defaultValue={t.bio || ""}
                      onBlur={async (e) => {
                        await api(`/admin/trainers/${t.id}`, { method: "PATCH", body: JSON.stringify({ bio: e.target.value }) });
                      }}
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      defaultChecked={t.isActive}
                      onChange={(e) => {
                        const next = e.target.checked;
                        const box = e.target;
                        box.checked = !next;
                        confirmAction({
                          title: next ? "Activate trainer" : "Deactivate trainer",
                          message: next
                            ? "Are you sure you want to mark this trainer active?"
                            : "Are you sure you want to mark this trainer inactive?",
                          confirmLabel: next ? "Activate" : "Deactivate",
                          tone: next ? "primary" : "danger",
                          success: next ? "Trainer activated" : "Trainer marked inactive",
                          run: async () => {
                            await api(`/admin/trainers/${t.id}`, { method: "PATCH", body: JSON.stringify({ isActive: next }) });
                            box.checked = next;
                          },
                        });
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
