import { useEffect, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { api, php, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

export function MemberPackagePay() {
  const { planId } = useParams();
  const navigate = useNavigate();
  const [plans, setPlans] = useState<any[]>(() => readCache<any[]>("/member/plans") ?? []);
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/member/memberships") ?? []);
  const [overview, setOverview] = useState<any>(() => readCache("/member/overview") ?? null);
  const [ready, setReady] = useState(false);
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();

  useEffect(() => {
    Promise.all([
      api<any[]>("/member/plans"),
      api<any[]>("/member/memberships"),
      api<any>("/member/overview"),
    ]).then(([list, mine, home]) => {
      setPlans(list);
      setRows(mine);
      setOverview(home);
      setReady(true);
    }).catch((e) => {
      setErr(e instanceof Error ? e.message : "Could not load this plan");
      setReady(true);
    });
  }, []);

  const plan = plans.find((item) => item.id === planId);
  const waiting = rows.some((row) => row.status === "pending");
  if (waiting || (ready && (!planId || !plan))) {
    return <Navigate to="/member/packages" replace />;
  }

  return (
    <div className="page-shell">
      <PageHeader
        kicker="Membership"
        title={plan ? `Pay for ${plan.name}` : "Pay for a plan"}
        description="Send the transaction reference and a photo of the payment. Admin reviews it before the membership starts."
      />
      {err ? <div className="flash">{err}</div> : null}
      {!plan ? (
        <SectionCard title="Plan"><SkeletonText lines={5} /></SectionCard>
      ) : (
        <>
          <SectionCard title={plan.name}>
            <div className="price-figure">{php(plan.pricePhp)}</div>
            <p className="muted">{plan.durationDays} days{plan.description ? ` · ${plan.description}` : ""}</p>
          </SectionCard>
          <SectionCard title="Membership QR">
            {overview?.membershipQrUrl ? <img className="qr" src={overview.membershipQrUrl} alt="Membership payment QR" /> : <EmptyState title="No membership QR yet" description="Admin has not uploaded the QR used for package payments." />}
          </SectionCard>
          <SectionCard title="Payment">
            <label className="field">
              <span>Transaction reference</span>
              <input value={reference} onChange={(e) => setReference(e.target.value)} />
            </label>
            <label className="field">
              <span>Payment proof</span>
              <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
            <button className="btn" onClick={() => {
              setErr("");
              if (!file) { setErr("Payment proof is required"); return; }
              confirmAction({
                title: "Submit payment",
                message: "Are you sure you want to submit this payment?",
                confirmLabel: "Submit",
                tone: "primary",
                success: "Payment sent for admin review",
                run: async () => {
                  try {
                    const body = new FormData();
                    body.append("planId", plan.id);
                    body.append("reference", reference);
                    body.append("file", file);
                    await api("/member/memberships", { method: "POST", body });
                    navigate("/member/packages", { state: { msg: "Payment sent for admin review" } });
                  } catch (e) {
                    const message = e instanceof Error ? e.message : "Could not submit payment";
                    setErr(message);
                    throw new Error(message);
                  }
                },
              });
            }}>Submit payment</button>
          </SectionCard>
        </>
      )}
    </div>
  );
}
