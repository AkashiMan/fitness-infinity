import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Me } from "../../App";
import { api, php, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonStats, SkeletonText, StatTile, StatusChip, greeting, useConfirm } from "../../components/ui";

export function MemberHome() {
  const me = useOutletContext<Me>();
  const name = me.fullName?.split(" ")[0] || "Member";
  const [d, setD] = useState<any>(() => readCache("/member/overview") ?? null);
  const [bookings, setBookings] = useState<any[]>(() => readCache<any[]>("/member/appointments") ?? []);
  const [reason, setReason] = useState("");
  const [account, setAccount] = useState("");
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();
  async function loadOverview() {
    setD(await api("/member/overview"));
  }
  useEffect(() => {
    loadOverview().catch(() => undefined);
    api<any[]>("/member/appointments").then(setBookings).catch(() => undefined);
  }, []);
  const m = d?.membership;
  const request = d?.refundRequest;
  const eligible = Boolean(m && ["active", "pending"].includes(m.status));
  const openRequest = Boolean(request && request.status === "pending" && m && request.membershipId === m.id);
  const canRequest = eligible && !openRequest;
  const open = bookings.filter((booking) => !["cancelled", "expired", "completed", "no_show"].includes(booking.status));
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="page-shell">
      <PageHeader kicker={greeting()} title={name} description={today} />
      {err ? <div className="flash">{err}</div> : null}
      {!d ? <SkeletonStats count={3} /> : (
      <div className="stat-grid">
        <StatTile label="Open bookings" value={d ? open.length : "—"} hint="Still on your schedule" to="/member/bookings" />
        <StatTile label="Session fee" value={d ? php(d.sessionFeePhp) : "—"} hint="Per booked hour" to="/member/calendar" />
        <StatTile label="Membership" value={d ? (m ? m.status : "None") : "—"} hint={m ? m.plan.name : "Buy a package for admin review"} to="/member/packages" />
      </div>
      )}
      {!d ? null : (d.bookingGate ?? (d.canBook ? "active" : "none")) === "active" ? (
        <Link className="action-tile" to="/member/calendar">
          <span className="action-tile-icon">+</span>
          <span>
            <div className="action-tile-title">Book a session</div>
            <div className="action-tile-hint">Pick a date, then a time. The trainer reviews the session payment.</div>
          </span>
        </Link>
      ) : (d.bookingGate ?? (d.canBook ? "active" : "none")) === "pending" ? (
        <div className="action-tile">
          <span className="action-tile-icon">+</span>
          <span>
            <div className="action-tile-title">Waiting for admin review</div>
            <div className="action-tile-hint">Booking stays closed until your package payment is approved.</div>
          </span>
        </div>
      ) : (
        <Link className="action-tile" to="/member/packages">
          <span className="action-tile-icon">+</span>
          <span>
            <div className="action-tile-title">Choose a membership</div>
            <div className="action-tile-hint">Admin must approve the package before booking opens.</div>
          </span>
        </Link>
      )}
      <div className="section-grid two">
        <SectionCard title="Membership">
          {!d ? (
            <SkeletonList rows={1} />
          ) : m ? (
            <div className="list-row">
              <div className="session-main">
                <div className="session-head">
                  <strong>{m.plan.name}</strong>
                  <StatusChip status={m.status} />
                </div>
                <div className="muted">{fmt(m.startsAt, "MMM d")} – {fmt(m.endsAt, "MMM d, yyyy")}</div>
              </div>
            </div>
          ) : (
            <EmptyState title="No membership on file" description="Choose a package and submit payment. Admin reviews it before you can book." />
          )}
        </SectionCard>
        <SectionCard title="Membership QR">
          {!d ? <SkeletonText lines={3} /> : d.membershipQrUrl ? <img className="qr" src={d.membershipQrUrl} alt="Membership payment QR" /> : <EmptyState title="No membership QR yet" description="Admin uploads this QR for package payments." />}
        </SectionCard>
      </div>
      <SectionCard title="Refund request">
        {!d ? <SkeletonList rows={2} /> : (
          <>
            {request ? (
              <div className="list-row" style={{ marginBottom: canRequest || !eligible ? 14 : 0 }}>
                <div className="session-main">
                  <div className="session-head">
                    <strong>{request.membership?.plan?.name || "Package"} · {php(request.amountPhp)}</strong>
                    <StatusChip status={request.status} />
                  </div>
                  <p className="muted">{request.reason}</p>
                  {request.status === "denied" && request.denyNote ? <p className="muted">Admin note: {request.denyNote}</p> : null}
                  {request.status === "approved" ? <p className="muted">The gym will send the refund to the account you provided.</p> : null}
                </div>
              </div>
            ) : null}
            {canRequest ? (
              <>
                <label className="field">
                  <span>Reason for refund</span>
                  <textarea value={reason} onChange={(e) => setReason(e.target.value)} required />
                </label>
                <label className="field">
                  <span>Refund account details</span>
                  <textarea value={account} onChange={(e) => setAccount(e.target.value)} placeholder="Bank account or GCash number and name" required />
                </label>
                <button className="btn" type="button" onClick={() => {
                  const trimmedReason = reason.trim();
                  const trimmedAccount = account.trim();
                  if (!trimmedReason || !trimmedAccount) {
                    setErr("Reason and refund account details are required");
                    return;
                  }
                  confirmAction({
                    title: "Request refund",
                    message: `Are you sure you want to request a refund of ${php(m.plan.pricePhp)} for ${m.plan.name}?`,
                    confirmLabel: "Submit request",
                    tone: "primary",
                    success: "Refund request submitted",
                    run: async () => {
                      await api("/member/refund-requests", {
                        method: "POST",
                        body: JSON.stringify({ reason: trimmedReason, accountDetails: trimmedAccount }),
                      });
                      setReason("");
                      setAccount("");
                      setErr("");
                      await loadOverview();
                    },
                  });
                }}>Request refund</button>
              </>
            ) : !eligible ? (
              <EmptyState title="No package to refund" description="A refund request needs an active or pending package." />
            ) : null}
          </>
        )}
      </SectionCard>
      <SectionCard title="Announcements">
        {!d ? (
          <SkeletonList rows={2} />
        ) : d.announcements.length === 0 ? (
          <EmptyState title="No announcements" description="Notes from the gym will show up here." />
        ) : (
          <div className="list-stack">
            {d.announcements.map((a: any) => (
              <article className="list-row" key={a.id}>
                <div>
                  <strong>{a.title}</strong>
                  <p className="muted">{a.body}</p>
                </div>
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
