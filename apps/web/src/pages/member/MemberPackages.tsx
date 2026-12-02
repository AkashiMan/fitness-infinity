import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, php, readCache } from "../../lib/api";
import { activePlanMessage, formatDays, PENDING_PLAN_MESSAGE } from "../../lib/days";
import { EmptyState, PageHeader, QrImage, SectionCard, SkeletonList, StatTile, StatusChip, useConfirm } from "../../components/ui";

type Plan = {
  id: string;
  name: string;
  description: string | null;
  pricePhp: number;
  durationDays: number;
  benefits?: string[];
};

type MembershipRow = {
  id: string;
  status: string;
  planId: string;
  startsAt: string;
  endsAt: string;
  reference: string | null;
  proofStoragePath: string | null;
  rejectReason: string | null;
  plan: { name: string };
};

export function MemberPackages() {
  const location = useLocation();
  const notice = (location.state as { msg?: string } | null)?.msg || "";
  const [plans, setPlans] = useState<Plan[]>(() => readCache<Plan[]>("/member/plans") ?? []);
  const [rows, setRows] = useState<MembershipRow[]>(() => readCache<MembershipRow[]>("/member/memberships") ?? []);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [accountName, setAccountName] = useState("");
  const [loaded, setLoaded] = useState(() => readCache("/member/plans") !== undefined);
  const [chosenId, setChosenId] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [reference, setReference] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    const [list, mine, overview] = await Promise.all([
      api<Plan[]>("/member/plans"),
      api<MembershipRow[]>("/member/memberships"),
      api<{ membershipQrUrl: string | null; paymentAccountName: string | null }>("/member/overview"),
    ]);
    setPlans(list);
    setRows(mine);
    setQrUrl(overview.membershipQrUrl);
    setAccountName(overview.paymentAccountName || "");
    setLoaded(true);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  const now = Date.now();
  const active = rows.find((row) => row.status === "active" && new Date(row.startsAt).getTime() <= now && new Date(row.endsAt).getTime() >= now);
  const pending = rows.find((row) => row.status === "pending");
  const planLock = active
    ? activePlanMessage(new Date(active.endsAt))
    : pending
      ? PENDING_PLAN_MESSAGE
      : "";
  const featuredId = useMemo(() => {
    const quarterly = plans.find((plan) => String(plan.name).toLowerCase() === "quarterly");
    return quarterly?.id ?? null;
  }, [plans]);
  const current = rows.find((row) => row.status === "active") || rows[0];
  const chosen = plans.find((plan) => plan.id === chosenId) || null;

  function submit() {
    if (!chosen || !proof || !reference.trim()) {
      setErr("Payment proof and a transaction reference number are required");
      return;
    }
    confirmAction({
      title: "Submit membership payment",
      message: `Are you sure you want to submit payment for ${chosen.name}?`,
      confirmLabel: "Submit",
      tone: "primary",
      success: "Payment submitted",
      run: async () => {
        setBusy(chosen.id);
        try {
          const body = new FormData();
          body.append("planId", chosen.id);
          body.append("reference", reference.trim());
          body.append("file", proof);
          await api("/member/memberships", { method: "POST", body });
          setErr("");
          setChosenId("");
          setProof(null);
          setReference("");
          await load();
        } catch (e) {
          const message = e instanceof Error ? e.message : "Could not submit this payment";
          setErr(message);
          throw new Error(message);
        } finally {
          setBusy("");
        }
      },
    });
  }

  return (
    <div className="page-shell">
      <PageHeader
        kicker="Membership"
        title="Membership packages"
        description="Pay with the membership QR, then send a proof photo. An admin checks it before the membership is active."
      />
      {err ? <div className="flash">{err}</div> : null}
      {notice ? <div className="okmsg">{notice}</div> : null}
      <div className="stat-grid">
        <StatTile label="Current plan" value={current ? current.plan.name : "None"} hint={current ? current.status : "No membership on file"} />
        <StatTile label="Waiting review" value={rows.filter((row) => row.status === "pending").length} hint="Submitted package payments" />
      </div>
      {plans.length === 0 ? (
        <SectionCard title="Packages">
          {loaded ? <EmptyState title="No packages" description="Active membership packages will show up here." /> : <SkeletonList rows={3} />}
        </SectionCard>
      ) : (
        <div className="price-grid">
          {plans.map((plan) => {
            const featured = plan.id === featuredId;
            const locked = Boolean(planLock);
            return (
              <article className={`price-card${featured ? " featured" : ""}`} key={plan.id}>
                {featured ? <div className="price-badge">Most popular</div> : null}
                <div>
                  <h2>{plan.name}</h2>
                  <p className="price-desc">{plan.description || "Gym membership"}</p>
                </div>
                <div className="price-figure">{php(plan.pricePhp)}</div>
                <div className="muted">{plan.durationDays >= 28 ? `${php(plan.pricePhp / (plan.durationDays / 30))} per month` : `${php(plan.pricePhp / plan.durationDays)} per day`} · {formatDays(plan.durationDays)}</div>
                <ul className="price-benefits">
                  {(plan.benefits?.length ? plan.benefits : ["Gym access for this plan"]).map((benefit: string) => (
                    <li key={benefit}>{benefit}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={chosenId === plan.id ? "btn" : featured ? "btn secondary" : "btn price-choose"}
                  disabled={busy !== "" || locked}
                  onClick={() => {
                    setErr("");
                    setChosenId(plan.id);
                    setProof(null);
                  }}
                >
                  {chosenId === plan.id ? "Selected" : "Choose plan"}
                </button>
                {planLock ? <p className="muted">{planLock}</p> : null}
              </article>
            );
          })}
        </div>
      )}
      {chosen && !planLock ? (
        <SectionCard title={`Pay for ${chosen.name}`}>
          <QrImage src={qrUrl} alt="Membership payment QR" empty="Upload your gym's real membership QR" />
          {accountName ? <p>Account name: {accountName}</p> : null}
          <p className="muted">Send {php(chosen.pricePhp)} for {chosen.name}, then upload a photo of the payment.</p>
          <label className="field">
            <span>Transaction reference number</span>
            <input value={reference} onChange={(e) => setReference(e.target.value)} />
          </label>
          <label className="field">
            <span>Payment proof</span>
            <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] || null)} />
          </label>
          <button className="btn" type="button" disabled={busy !== ""} onClick={submit}>Submit payment</button>
        </SectionCard>
      ) : null}
      {planLock ? (
        <SectionCard title="Plan locked">
          <p className="muted">{planLock}</p>
        </SectionCard>
      ) : null}
      <SectionCard title="Your payments">
        {!loaded ? <SkeletonList rows={2} /> : rows.length === 0 ? (
          <EmptyState title="No membership payments" description="A package you submit will be listed here until admin reviews it." />
        ) : (
          <div className="data-scroll">
          <div className="list-stack">
            {rows.map((row) => (
              <div className="list-row" key={row.id}>
                <div className="session-main">
                  <div className="session-head">
                    <strong>{row.plan.name}</strong>
                    <StatusChip status={row.status} />
                  </div>
                  {row.reference ? <div className="muted">Reference {row.reference}</div> : null}
                  {row.rejectReason ? <div className="muted">{row.rejectReason}</div> : null}
                </div>
              </div>
            ))}
          </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
