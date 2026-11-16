import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, php, readCache, referenceError } from "../../lib/api";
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
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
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

  const proofWaiting = rows.some((row) => row.status === "pending" && row.proofStoragePath);
  const openPlanId = rows.find((row) => row.status === "pending" && !row.proofStoragePath)?.planId;
  const featuredId = useMemo(() => {
    const quarterly = plans.find((plan) => String(plan.name).toLowerCase() === "quarterly");
    return quarterly?.id ?? null;
  }, [plans]);
  const current = rows.find((row) => row.status === "active") || rows[0];
  const chosen = plans.find((plan) => plan.id === chosenId) || null;

  function submit() {
    if (!chosen || !proof) {
      setErr("Payment proof is required");
      return;
    }
    const invalid = referenceError(reference);
    if (invalid) {
      setErr(invalid);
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
          setReference("");
          setProof(null);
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
        description="Pay with the membership QR, then send a transaction reference and a proof photo. An admin checks it before the membership is active."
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
            const locked = proofWaiting || Boolean(openPlanId && openPlanId !== plan.id);
            return (
              <article className={`price-card${featured ? " featured" : ""}`} key={plan.id}>
                {featured ? <div className="price-badge">Most popular</div> : null}
                <div>
                  <h2>{plan.name}</h2>
                  <p className="price-desc">{plan.description || "Gym membership"}</p>
                </div>
                <div className="price-figure">{php(plan.pricePhp)}</div>
                <div className="muted">{plan.durationDays >= 28 ? `${php(plan.pricePhp / (plan.durationDays / 30))} per month` : `${php(plan.pricePhp / plan.durationDays)} per day`} · {plan.durationDays} days</div>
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
              </article>
            );
          })}
        </div>
      )}
      {chosen && !proofWaiting ? (
        <SectionCard title={`Pay for ${chosen.name}`}>
          <QrImage src={qrUrl} alt="Membership payment QR" empty="Upload your gym's real membership QR" />
          {accountName ? <p>Account name: {accountName}</p> : null}
          <p className="muted">Send {php(chosen.pricePhp)} for {chosen.name}, then enter the reference from your receipt and a photo of the payment.</p>
          <div className="field-grid">
            <label className="field">
              <span>Transaction reference number</span>
              <input value={reference} onChange={(e) => setReference(e.target.value)} />
              <span className="field-help">6 to 30 letters or numbers, from your GCash or bank receipt.</span>
            </label>
            <label className="field">
              <span>Payment proof</span>
              <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] || null)} />
            </label>
          </div>
          <button className="btn" type="button" disabled={busy !== ""} onClick={submit}>Submit payment</button>
        </SectionCard>
      ) : null}
      {proofWaiting ? (
        <SectionCard title="Payment in review">
          <p className="muted">A payment is already waiting for admin review. You can choose another plan after that review finishes.</p>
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
                  <div className="muted">{row.reference ? `Transaction reference number ${row.reference}` : "No transaction reference number"}{row.rejectReason ? ` · ${row.rejectReason}` : ""}</div>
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
