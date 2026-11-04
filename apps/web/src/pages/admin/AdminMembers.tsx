import { useEffect, useState } from "react";
import { api, php } from "../../lib/api";
import { fmt } from "../../lib/time";

export function AdminMembers() {
  const [rows, setRows] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [err, setErr] = useState("");

  async function load() {
    const [m, p] = await Promise.all([api<any[]>("/admin/members"), api<any[]>("/admin/plans")]);
    setRows(m);
    setPlans(p);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  return (
    <div>
      <h1>Members</h1>
      {err ? <div className="flash">{err}</div> : null}
      <div className="panel">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Membership</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const mem = r.memberships?.[0];
              return (
                <tr key={r.id}>
                  <td>{r.fullName || "—"}</td>
                  <td>{r.email}</td>
                  <td>
                    <select
                      value={r.role}
                      onChange={async (e) => {
                        await api(`/admin/users/${r.id}/role`, { method: "PATCH", body: JSON.stringify({ role: e.target.value }) });
                        load();
                      }}
                    >
                      <option value="member">member</option>
                      <option value="trainer">trainer</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td>
                    {mem ? `${mem.plan.name} until ${fmt(mem.endsAt, "MMM d, yyyy")} (${mem.status})` : "None"}
                  </td>
                  <td>
                    <select
                      defaultValue=""
                      onChange={async (e) => {
                        if (!e.target.value) return;
                        await api("/admin/memberships", { method: "POST", body: JSON.stringify({ memberId: r.id, planId: e.target.value }) });
                        e.target.value = "";
                        load();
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
      </div>
    </div>
  );
}
