import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { startMembershipCheckout } from "../../lib/mayaCheckout";
import { PageHeader } from "../../components/ui";

export function MemberPackagePay() {
  const { planId } = useParams();
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!planId) return;
    startMembershipCheckout(planId).catch((e) => {
      setErr(e instanceof Error ? e.message : "Could not open checkout");
    });
  }, [planId]);

  return (
    <div className="page-shell">
      <PageHeader kicker="Membership" title="Checkout" description="Opening the payment page." />
      {err ? <div className="flash">{err}</div> : <p>Opening checkout…</p>}
      <Link className="btn secondary" to="/member/packages">Back to packages</Link>
    </div>
  );
}
