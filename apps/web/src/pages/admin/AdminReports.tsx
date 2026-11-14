import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip } from "../../components/ui";

export function AdminReports() {
  const [r, setR] = useState<any>(() => readCache("/admin/reports") ?? null);
  const [err, setErr] = useState("");
  useEffect(() => { api("/admin/reports").then(setR).catch((e) => setErr(e.message)); }, []);
  return (
    <div className="page-shell">
      <PageHeader title="Reports" description="Money collected, refunds, and how sessions are distributed by status." />
      {err ? <div className="flash">{err}</div> : null}
      {!r ? <SkeletonStats count={4} /> : (
      <div className="stat-grid">
        <StatTile label="Verified payments" value={r.verifiedPayments} hint="Sessions and memberships" />
        <StatTile label="Revenue" value={php(r.revenuePhp)} hint="Memberships and session fees, after refunds sent" />
        <StatTile label="Refunds queued" value={php(r.refundsQueuedPhp)} hint="Still to send" />
        <StatTile label="Refunds sent" value={php(r.refundsSentPhp)} hint="Marked complete" />
      </div>
      )}
      <SectionCard title="Appointments by status">
        {!r ? <SkeletonList rows={3} /> : r.appointments?.length ? (
          <div className="list-stack">
            {r.appointments.map((a: any) => (
              <div className="list-row" key={a.status}>
                <StatusChip status={a.status} />
                <strong>{a._count}</strong>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState title="No sessions yet" description="Status totals appear after the first booking." />
        )}
      </SectionCard>
    </div>
  );
}
