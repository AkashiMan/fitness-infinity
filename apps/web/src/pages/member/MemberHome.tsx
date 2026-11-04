import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Me } from "../../App";
import { api, php, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonStats, SkeletonText, StatTile, StatusChip, greeting } from "../../components/ui";

export function MemberHome() {
  const me = useOutletContext<Me>();
  const name = me.fullName?.split(" ")[0] || "Member";
  const [d, setD] = useState<any>(() => readCache("/member/overview") ?? null);
  const [bookings, setBookings] = useState<any[]>(() => readCache<any[]>("/member/appointments") ?? []);
  useEffect(() => {
    api("/member/overview").then(setD).catch(() => undefined);
    api<any[]>("/member/appointments").then(setBookings).catch(() => undefined);
  }, []);
  const m = d?.membership;
  const open = bookings.filter((booking) => !["cancelled", "expired", "completed", "no_show"].includes(booking.status));
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="page-shell">
      <PageHeader kicker={greeting()} title={name} description={today} />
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
