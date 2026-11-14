import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonTable, StatusChip, useConfirm } from "../../components/ui";

const ROLES = ["member", "trainer", "admin"];

function displayName(row: { fullName?: string | null }) {
  return row.fullName?.trim() || "—";
}

function packageName(row: { memberships?: { plan?: { name?: string } }[] }) {
  return row.memberships?.[0]?.plan?.name || "";
}

export function AdminMembers() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/admin/members") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/members") !== undefined);
  const [err, setErr] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [role, setRole] = useState("");
  const [membership, setMembership] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    setRows(await api<any[]>("/admin/members"));
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  const names = [...new Set(rows.map(displayName))].sort((a, b) => a.localeCompare(b));
  const goals = [...new Set(rows.map((row) => row.goal || "Maintenance"))].sort((a, b) => a.localeCompare(b));
  const packages = [...new Set(rows.map(packageName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const query = email.trim().toLowerCase();
  const visible = rows.filter((row) => {
    if (query && !String(row.email || "").toLowerCase().includes(query)) return false;
    if (name && displayName(row) !== name) return false;
    if (goal && (row.goal || "Maintenance") !== goal) return false;
    if (role && row.role !== role) return false;
    if (membership === "none") return !packageName(row);
    if (membership && packageName(row) !== membership) return false;
    return true;
  });

  return (
    <div className="page-shell page-fill">
      <PageHeader title="Members" description="Change a role. Refund appears only after that member asks for one." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="People">
        {!ready ? <SkeletonTable rows={6} cols={6} /> : rows.length === 0 ? (
          <EmptyState title="No accounts yet" description="Members appear here after they register." />
        ) : (
          <>
            <div className="filters">
              <label className="field">
                <span>Email</span>
                <input type="search" value={email} placeholder="Search by email" onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="field">
                <span>Name</span>
                <select value={name} onChange={(e) => setName(e.target.value)}>
                  <option value="">All</option>
                  {names.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Goal</span>
                <select value={goal} onChange={(e) => setGoal(e.target.value)}>
                  <option value="">All</option>
                  {goals.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Role</span>
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="">All</option>
                  {ROLES.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Membership</span>
                <select value={membership} onChange={(e) => setMembership(e.target.value)}>
                  <option value="">All</option>
                  <option value="none">None</option>
                  {packages.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            </div>
            {visible.length === 0 ? (
              <EmptyState title="No matching accounts" description="Try another email or a different filter." />
            ) : (
              <div className="data-scroll">
              <table className="member-table">
                <colgroup>
                  <col className="col-name" />
                  <col className="col-email" />
                  <col className="col-goal" />
                  <col className="col-role" />
                  <col className="col-plan" />
                  <col className="col-act" />
                </colgroup>
                <thead><tr><th>Name</th><th>Email</th><th>Goal</th><th>Role</th><th>Membership</th><th></th></tr></thead>
                <tbody>
                  {visible.map((r) => {
                    const mem = r.memberships?.[0];
                    return (
                      <tr key={r.id}>
                        <td>{displayName(r)}</td>
                        <td>{r.email}</td>
                        <td>{r.goal || "Maintenance"}</td>
                        <td>
                          <span className={`role-pill role-${r.role}`}>
                            <select
                              value={r.role}
                              onChange={(e) => {
                                const next = e.target.value;
                                confirmAction({
                                  title: "Change role",
                                  message: `Are you sure you want to change this account to ${next}?`,
                                  confirmLabel: "Change role",
                                  tone: "primary",
                                  success: "Role updated",
                                  run: async () => {
                                    await api(`/admin/users/${r.id}/role`, { method: "PATCH", body: JSON.stringify({ role: next }) });
                                    await load();
                                  },
                                });
                              }}
                            >
                              {ROLES.map((item) => <option key={item} value={item}>{item}</option>)}
                            </select>
                          </span>
                        </td>
                        <td>
                          {mem ? (() => {
                            const planLine = `${mem.plan.name} until ${fmt(mem.endsAt, "MMM d, yyyy")}`;
                            const planTitle = `${planLine} ${String(mem.status).replaceAll("_", " ")}`;
                            return (
                              <span className="member-plan" title={planTitle}>
                                <span className="member-plan-name">{planLine}</span>
                                <StatusChip status={mem.status} />
                              </span>
                            );
                          })() : "None"}
                        </td>
                        <td>
                          <div className="row">
                            {(() => {
                              const request = r.refundRequests?.[0];
                              const asked = request && ["active", "pending"].includes(request.membership?.status);
                              if (!asked) return null;
                              return (
                                <button className="btn danger" title={request.reason} onClick={() => confirmAction({
                                  title: "Refund membership",
                                  message: `${displayName(r)} asked for a refund of ${request.membership.plan.name} because: ${request.reason}. The package will end and ${php(request.amountPhp)} will be queued.`,
                                  confirmLabel: "Refund",
                                  tone: "danger",
                                  success: "Refund queued",
                                  run: async () => { await api(`/admin/refund-requests/${request.id}/approve`, { method: "POST" }); await load(); },
                                })}>Refund</button>
                              );
                            })()}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            )}
          </>
        )}
      </SectionCard>
    </div>
  );
}
