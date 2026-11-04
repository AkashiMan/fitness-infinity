import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonList, StatusChip, useConfirm } from "../../components/ui";

const empty = { id: "", name: "", description: "", benefits: "", durationDays: "30", pricePhp: "1500", isActive: true };

export function AdminPackages() {
  const [plans, setPlans] = useState<any[]>(() => readCache<any[]>("/admin/plans") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/plans") !== undefined);
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    setPlans(await api<any[]>("/admin/plans"));
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  function save() {
    confirmAction({
      title: "Save package",
      message: "Are you sure you want to save this package?",
      confirmLabel: "Save",
      tone: "primary",
      success: "Package saved",
      run: async () => {
        setErr(""); setMsg("");
        const payload = {
          name: form.name,
          description: form.description,
          benefits: form.benefits,
          durationDays: Number(form.durationDays),
          pricePhp: Number(form.pricePhp),
          isActive: form.isActive,
        };
        try {
          if (form.id) {
            await api(`/admin/plans/${form.id}`, { method: "PATCH", body: JSON.stringify(payload) });
          } else {
            await api("/admin/plans", { method: "POST", body: JSON.stringify(payload) });
          }
          setForm(empty);
          setMsg("Package saved");
          await load();
        } catch (e) {
          const message = e instanceof Error ? e.message : "Save failed";
          setErr(message);
          throw new Error(message);
        }
      },
    });
  }

  return (
    <div className="page-shell">
      <PageHeader title="Membership packages" description="Set the name, price, length, and benefits members see before they submit a payment." />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      <SectionCard title={form.id ? "Edit package" : "New package"}>
        <label className="field"><span>Name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field"><span>Description</span><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label className="field"><span>Benefits, one per line</span><textarea value={form.benefits} onChange={(e) => setForm({ ...form, benefits: e.target.value })} rows={4} /></label>
        <div className="row">
          <label className="field"><span>Days</span><input type="number" value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} /></label>
          <label className="field"><span>Price PHP</span><input type="number" value={form.pricePhp} onChange={(e) => setForm({ ...form, pricePhp: e.target.value })} /></label>
        </div>
        <label className="field"><span>Active</span><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /></label>
        <div className="row">
          <button className="btn" onClick={save}>Save package</button>
          {form.id ? <button className="btn secondary" onClick={() => setForm(empty)}>Clear</button> : null}
        </div>
      </SectionCard>
      <SectionCard title="Catalog">
        {!ready ? <SkeletonList rows={3} /> : plans.length === 0 ? (
          <EmptyState title="No packages" description="Create a package and members can pay for it." />
        ) : (
          <div className="list-stack">
            {plans.map((plan) => (
              <div className="list-row" key={plan.id}>
                <div>
                  <strong>{plan.name}</strong>
                  <div className="muted">{plan.durationDays} days · {php(plan.pricePhp)} · {(plan.benefits || []).join(", ") || "No benefits listed"}</div>
                </div>
                <div className="row">
                  <StatusChip status={plan.isActive ? "active" : "cancelled"} />
                  <button className="btn secondary" onClick={() => setForm({
                    id: plan.id,
                    name: plan.name,
                    description: plan.description || "",
                    benefits: (plan.benefits || []).join("\n"),
                    durationDays: String(plan.durationDays),
                    pricePhp: String(plan.pricePhp),
                    isActive: plan.isActive,
                  })}>Edit</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
