import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Me } from "../../App";
import { api, php, readCache } from "../../lib/api";
import { daysRemaining, formatDays, manilaLongDate } from "../../lib/days";
import { fmt, sessionStatusLabel } from "../../lib/time";
import { EmptyState, PageHeader, QrImage, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip, greeting, useConfirm } from "../../components/ui";

export function MemberHome() {
  const me = useOutletContext<Me>();
  const name = me.fullName?.split(" ")[0] || "Member";
  const [d, setD] = useState<any>(() => readCache("/member/overview") ?? null);
  const [bookings, setBookings] = useState<any[]>(() => readCache<any[]>("/member/appointments") ?? []);
  const [reason, setReason] = useState("");
  const [detail, setDetail] = useState("");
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
  const next = [...open].sort((a, b) => +new Date(a.startsAt) - +new Date(b.startsAt))[0];
  const activePlan = Boolean(m && d?.bookingGate === "active" && m.endsAt);
  const daysLeft = activePlan ? daysRemaining(new Date(m.endsAt)) : null;
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="page-shell">
      <PageHeader kicker={greeting()} title={name} description={today} />
      {err ? <div className="flash">{err}</div> : null}
      {!d ? <SkeletonStats count={2} /> : (
      <div className="stat-grid">
        {activePlan ? (
          <StatTile label="Days remaining" value={formatDays(daysLeft || 0)} hint={`Active until ${manilaLongDate(new Date(m.endsAt))}`} />
        ) : (
          <StatTile label="Walk-in fee" value={d ? php(d.sessionFeePhp) : "—"} />
        )}
        <StatTile label="Membership" value={d ? (m ? m.status : "None") : "—"} hint={m ? m.plan.name : "Buy a package for admin review"} to="/member/packages" />
      </div>
      )}
      {!d ? null : (d.bookingGate ?? (d.canBook ? "active" : "none")) === "active" ? (
        <Link className="action-tile" to="/member/book">
          <span className="action-tile-icon">+</span>
          <span>
            <div className="action-tile-title">Book a session</div>
            <div className="action-tile-hint">Choose a trainer, a date, and the hours you want, then pay with that trainer's QR.</div>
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
      <Link className="action-tile" to="/member/attendance">
        <span className="action-tile-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" width="22" height="22">
            <rect x="4" y="4" width="6" height="6" /><rect x="14" y="4" width="6" height="6" /><rect x="4" y="14" width="6" height="6" />
            <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" />
          </svg>
        </span>
        <span>
          <div className="action-tile-title">My QR</div>
          <div className="action-tile-hint">Show this at the front desk to check in.</div>
        </span>
      </Link>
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
                <div className="muted">{fmt(m.startsAt, "MMM d")} – {fmt(m.endsAt, "MMM d, yyyy")}{daysLeft != null ? ` · ${formatDays(daysLeft)} remaining` : ""}</div>
              </div>
            </div>
          ) : (
            <EmptyState title="No membership on file" description="Choose a package and submit payment. Admin reviews it before you can book." />
          )}
        </SectionCard>
        {next ? (
          <SectionCard title="Next booked session">
            <div className="list-row">
              <div className="session-main">
                <div className="session-head">
                  <strong>{fmt(next.startsAt)} – {fmt(next.endsAt, "h:mm a")}</strong>
                  <StatusChip status={sessionStatusLabel(next.status, next.startsAt)} />
                </div>
                <div className="muted">{next.trainer?.profile?.fullName || next.purpose || "Session"}</div>
              </div>
            </div>
          </SectionCard>
        ) : null}
        {d?.membershipQrUrl ? (
          <SectionCard title="Membership QR">
            <QrImage src={d.membershipQrUrl} alt="Membership payment QR" empty="Upload your gym's real payment QR" />
            {d.paymentAccountName ? <p>Account name: {d.paymentAccountName}</p> : null}
          </SectionCard>
        ) : null}
      </div>
      <SectionCard title="Refund request">
        {!d ? <SkeletonList rows={2} /> : (
          <>
            {request ? (
              <div className="list-row" style={{ marginBottom: canRequest || !eligible ? 14 : 0 }}>
                <div className="session-main">
                  <div className="session-head">
                    <strong>Owed to you · {php(request.amountPhp)}</strong>
                    <StatusChip status={request.status} />
                  </div>
                  <p className="muted">Why: {request.reason}</p>
                  {request.membership?.reference ? <p className="muted">Payment reference {request.membership.reference}</p> : null}
                  {request.duplicateReference || request.duplicateProof ? <div className="flash">Duplicate</div> : null}
                  {request.status === "denied" && request.denyNote ? <p className="muted">Admin note: {request.denyNote}</p> : null}
                  {request.status === "approved" ? <p className="muted">The gym will send the refund to the account you provided.</p> : null}
                </div>
              </div>
            ) : null}
            {canRequest ? (
              <>
                <div className="field-grid">
                <label className="field wide">
                  <span>Why you want a refund</span>
                  <select value={reason} onChange={(e) => { setReason(e.target.value); setErr(""); }}>
                    <option value="">Choose a reason</option>
                    {(d.refundReasons || []).map((item: string) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                {reason === "Other" ? (
                  <label className="field wide">
                    <span>Tell us a bit more</span>
                    <textarea rows={3} value={detail} onChange={(e) => setDetail(e.target.value)} required />
                  </label>
                ) : null}
                <label className="field wide">
                  <span>Account the gym should pay</span>
                  <textarea rows={3} value={account} onChange={(e) => setAccount(e.target.value)} placeholder="Bank account or GCash number and name" required />
                </label>
                </div>
                <button className="btn" type="button" onClick={() => {
                  const trimmedAccount = account.trim();
                  const trimmedDetail = detail.trim();
                  if (!reason || !trimmedAccount || (reason === "Other" && !trimmedDetail)) {
                    setErr(reason === "Other" && !trimmedDetail ? "Tell us a bit more about why you want a refund" : "Choose a reason and add the refund account details");
                    return;
                  }
                  confirmAction({
                    title: "Request refund",
                    message: `Are you sure you want to request a refund of ${php(m.plan.pricePhp)} for ${m.plan.name}? Reason: ${reason === "Other" ? trimmedDetail : reason}.`,
                    confirmLabel: "Submit request",
                    tone: "primary",
                    success: "Refund request submitted",
                    run: async () => {
                      await api("/member/refund-requests", {
                        method: "POST",
                        body: JSON.stringify({
                          reason,
                          detail: reason === "Other" ? trimmedDetail : undefined,
                          accountDetails: trimmedAccount,
                        }),
                      });
                      setReason("");
                      setDetail("");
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
