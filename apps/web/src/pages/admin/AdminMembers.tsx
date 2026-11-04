import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonTable, StatusChip, useConfirm } from "../../components/ui";

export function AdminMembers() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/admin/members") ?? []);
  const [plans, setPlans] = useState<any[]>(() => readCache<any[]>("/admin/plans") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/members") !== undefined);
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    const [m, p] = await Promise.all([api<any[]>("/admin/members"), api<any[]>("/admin/plans")]);
    setRows(m);
    setPlans(p);
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  return (
    <div className="page-shell">
      <PageHeader title="Members" description="Change a role, assign a package directly, or cancel one. Members can also buy a package and wait for review." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="People">
        {!ready ? <SkeletonTable rows={6} cols={6} /> : rows.length === 0 ? (
          <EmptyState title="No accounts yet" description="Members appear here after they register." />
        ) : (
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Goal</th><th>Role</th><th>Membership</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const mem = r.memberships?.[0];
                return (
                  <tr key={r.id}>
                    <td>{r.fullName || "—"}</td>
                    <td>{r.email}</td>
                    <td>{r.goal || "Maintenance"}</td>
                    <td>
                      <select
                        value={r.role}
                        onChange={(e) => {
                          const role = e.target.value;
                          confirmAction({
                            title: "Change role",
                            message: `Are you sure you want to change this account to ${role}?`,
                            confirmLabel: "Change role",
                            tone: "primary",
                            success: "Role updated",
                            run: async () => {
                              await api(`/admin/users/${r.id}/role`, { method: "PATCH", body: JSON.stringify({ role }) });
                              await load();
                            },
                          });
                        }}
                      >
                        <option value="member">member</option>
                        <option value="trainer">trainer</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td>
                      {mem ? (
                        <span>{mem.plan.name} until {fmt(mem.endsAt, "MMM d, yyyy")} <StatusChip status={mem.status} /></span>
                      ) : "None"}
                    </td>
                    <td>
                      {mem && ["active", "pending"].includes(mem.status) ? (
                        <button className="btn secondary" onClick={() => confirmAction({
                          title: "Cancel membership",
                          message: "Are you sure you want to cancel this membership?",
                          confirmLabel: "Cancel membership",
                          tone: "danger",
                          success: "Membership cancelled",
                          run: async () => { await api(`/admin/memberships/${mem.id}/cancel`, { method: "POST" }); await load(); },
                        })}>Cancel</button>
                      ) : null}
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          const planId = e.target.value;
                          e.target.value = "";
                          if (!planId) return;
                          const plan = plans.find((item) => item.id === planId);
                          confirmAction({
                            title: "Assign plan",
                            message: `Are you sure you want to assign ${plan?.name || "this plan"}?`,
                            confirmLabel: "Assign",
                            tone: "primary",
                            success: "Plan assigned",
                            run: async () => {
                              await api("/admin/memberships", { method: "POST", body: JSON.stringify({ memberId: r.id, planId }) });
                              await load();
                            },
                          });
                        }}
                      >
                        <option value="">Assign plan…</option>
                        {plans.filter((p) => p.isActive).map((p) => (
                          <option key={p.id} value={p.id}>{p.name} · {php(p.pricePhp)}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </SectionCard>
    </div>
  );
}
