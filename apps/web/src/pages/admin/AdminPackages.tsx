import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { formatDays } from "../../lib/days";
import { EmptyState, Modal, PageHeader, SkeletonList, StatusChip, useConfirm } from "../../components/ui";

const empty = { id: "", name: "", description: "", benefits: "", durationDays: "30", pricePhp: "1500", isActive: true };

function snapshot(value: typeof empty) {
  return JSON.stringify(value);
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

export function AdminPackages() {
  const [plans, setPlans] = useState<any[]>(() => readCache<any[]>("/admin/plans") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/plans") !== undefined);
  const [form, setForm] = useState(empty);
  const [baseline, setBaseline] = useState(snapshot(empty));
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    setPlans(await api<any[]>("/admin/plans"));
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  function openForm(next: typeof empty) {
    setForm(next);
    setBaseline(snapshot(next));
    setOpen(true);
  }

  function save() {
    confirmAction({
      title: "Save package",
      message: "Are you sure you want to save this package?",
      confirmLabel: "Save",
      tone: "primary",
      success: "Package saved",
      run: async () => {
        setErr("");
        setMsg("");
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
          setOpen(false);
          setForm(empty);
          setBaseline(snapshot(empty));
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
      <PageHeader
        title="Membership packages"
        description="Set the name, price, length, and benefits members see before they submit a payment."
        actions={<button className="btn" type="button" onClick={() => openForm(empty)}>New package</button>}
      />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      {!ready ? <SkeletonList rows={3} /> : plans.length === 0 ? (
        <EmptyState
          title="No packages"
          description="Create a package and members can pay for it."
          action={<button className="btn" type="button" onClick={() => openForm(empty)}>New package</button>}
        />
      ) : (
        <div className="plan-grid">
          {plans.map((plan) => (
            <article className={`plan-card${plan.isActive ? "" : " is-off"}`} key={plan.id}>
              <div className="section-head">
                <h2>{plan.name}</h2>
                <StatusChip status={plan.isActive ? "active" : "inactive"} />
              </div>
              <div className="plan-price">{php(plan.pricePhp)}</div>
              <div className="muted">/ {formatDays(plan.durationDays)}</div>
              <ul className="plan-benefits">
                {plan.benefits?.length ? plan.benefits.map((benefit: string) => (
                  <li key={benefit}><CheckIcon />{benefit}</li>
                )) : <li>No benefits listed</li>}
              </ul>
              <button
                className="btn secondary"
                type="button"
                onClick={() => openForm({
                  id: plan.id,
                  name: plan.name,
                  description: plan.description || "",
                  benefits: (plan.benefits || []).join("\n"),
                  durationDays: String(plan.durationDays),
                  pricePhp: String(plan.pricePhp),
                  isActive: plan.isActive,
                })}
              >
                Edit
              </button>
            </article>
          ))}
        </div>
      )}
      <Modal
        open={open}
        size="md"
        title={form.id ? "Edit package" : "New package"}
        dirty={snapshot(form) !== baseline}
        onClose={() => setOpen(false)}
        footer={(requestClose) => (
          <>
            <button className="btn quiet" type="button" onClick={requestClose}>Cancel</button>
            <button className="btn" type="button" onClick={save}>Save package</button>
          </>
        )}
      >
        <div className="field-grid">
        <label className="field"><span>Name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
        <label className="field wide"><span>Description</span><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
        <label className="field wide"><span>Benefits, one per line</span><textarea rows={3} value={form.benefits} onChange={(e) => setForm({ ...form, benefits: e.target.value })} /></label>
        <label className="field"><span>Days</span><input type="number" value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} /></label>
        <label className="field"><span>Price PHP</span><input type="number" value={form.pricePhp} onChange={(e) => setForm({ ...form, pricePhp: e.target.value })} /></label>
        <label className="field"><span>Active</span><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /></label>
        </div>
      </Modal>
    </div>
  );
}
