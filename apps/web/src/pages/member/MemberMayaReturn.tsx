import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, php } from "../../lib/api";
import { PageHeader, SectionCard } from "../../components/ui";

type MayaStatus = {
  purpose: "membership" | "session";
  status: "pending" | "paid" | "failed" | "expired" | "cancelled";
  applied: boolean;
  amountPhp: number | string;
  requestReference: string;
};

export function MemberMayaReturn() {
  const { reference = "" } = useParams();
  const [row, setRow] = useState<MayaStatus | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let stopped = false;
    async function load() {
      try {
        const next = await api<MayaStatus>(`/member/maya/${reference}`);
        if (!stopped) {
          setRow(next);
          setErr("");
        }
        return next.status === "pending";
      } catch (e) {
        if (!stopped) setErr(e instanceof Error ? e.message : "Could not load this payment");
        return false;
      }
    }
    void load();
    const timer = window.setInterval(() => {
      void load().then((pending) => {
        if (!pending) window.clearInterval(timer);
      });
    }, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [reference]);

  const back = row?.purpose === "session" ? "/member/bookings" : "/member/packages";
  const message = !row
    ? "Waiting for Maya to confirm this payment."
    : row.status === "pending"
      ? "Waiting for Maya to confirm this payment."
      : row.status === "paid" && row.applied
        ? row.purpose === "membership"
          ? "Membership paid. Maya confirmed it."
          : "Session paid. Maya confirmed it."
        : row.status === "paid"
          ? "Maya confirmed the payment, but it could not be applied. Ask the front desk."
          : "Maya did not complete this payment. You can try again, or pay with a proof photo.";

  return (
    <div className="page-shell">
      <PageHeader kicker="Payment" title="Maya payment" description="This page waits for Maya. The browser return is not the payment." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title={row ? php(row.amountPhp) : "Payment"}>
        {err ? null : <p>{message}</p>}
        {row?.requestReference ? <p className="muted">Reference {row.requestReference}</p> : null}
        <Link className="btn secondary" to={back}>Back</Link>
      </SectionCard>
    </div>
  );
}
