import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Me } from "../../App";
import { api, php, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip, greeting } from "../../components/ui";

export function AdminHome() {
  const me = useOutletContext<Me>();
  const name = me.fullName?.split(" ")[0] || "Admin";
  const [d, setD] = useState<any>(() => readCache("/admin/dashboard") ?? null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api("/admin/dashboard").then(setD).catch((e) => setErr(e instanceof Error ? e.message : "Could not load the dashboard"));
  }, []);

  const reviewing = d?.pendingPreview || [];
  const upcoming = d?.upcomingPreview || [];

  return (
    <div className="page-shell">
      <PageHeader
        kicker={greeting()}
        title={name}
        description="Here is what needs attention in the gym today."
        actions={<Link className="btn" to="/admin/payments">Review payments</Link>}
      />
      {err ? <div className="flash">{err}</div> : null}
      {d ? (
      <div className="stat-grid">
        <StatTile label="Members" value={d.members} hint="Registered accounts" to="/admin/members" />
        <StatTile label="Active trainers" value={d.trainers} hint="Available for booking" to="/admin/trainers" />
        <StatTile label="Payments waiting" value={d.pendingMemberships ?? d.verifying} hint="Package payments for review" to="/admin/payments" />
        <StatTile label="Refunds queued" value={d.queuedRefunds} hint="Waiting to be sent" to="/admin/payments" />
        <StatTile label="Upcoming sessions" value={d.upcoming} hint="Approved by a trainer" to="/admin/appointments" />
      </div>
      ) : <SkeletonStats count={5} />}
      <div className="section-grid two">
        <SectionCard title="Package payments" action={<Link className="section-link" to="/admin/payments">View all</Link>}>
          {!d ? <SkeletonList rows={3} /> : reviewing.length === 0 ? (
            <EmptyState title="Nothing waiting" description="Membership payments members submit will show up here for review." />
          ) : (
            <div className="list-stack">
              {reviewing.map((row: any) => (
                <div className="list-row" key={row.id}>
                  <div>
                    <strong>{row.member.fullName || row.member.email}</strong>
                    <div className="muted">{row.plan.name} · {php(row.plan.pricePhp)}</div>
                  </div>
                  <StatusChip status={row.status} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
        <SectionCard title="Upcoming sessions" action={<Link className="section-link" to="/admin/appointments">Open schedule</Link>}>
          {!d ? <SkeletonList rows={3} /> : upcoming.length === 0 ? (
            <EmptyState title="No upcoming sessions" description="Sessions a trainer has approved will appear here." />
          ) : (
            <div className="list-stack">
              {upcoming.map((row: any) => (
                <div className="list-row" key={row.id}>
                  <div>
                    <strong>{row.member.fullName || row.member.email}</strong>
                    <div className="muted">{fmt(row.startsAt)} · {row.trainer?.profile?.fullName || "Trainer"}</div>
                  </div>
                  <StatusChip status={row.status} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
