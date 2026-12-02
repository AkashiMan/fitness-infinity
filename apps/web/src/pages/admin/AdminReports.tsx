import { useEffect, useMemo, useState } from "react";
import { api, download, php } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip, useToast } from "../../components/ui";

const PRESETS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "custom", label: "Custom" },
] as const;

const STATUSES = ["awaiting_payment", "verifying", "paid", "approved", "completed", "no_show", "cancelled", "expired"];

type Report = {
  label: string;
  verifiedPayments: number;
  revenuePhp: number;
  refundsQueuedPhp: number;
  refundsSentPhp: number;
  appointments: { status: string; count: number }[];
  membershipRevenuePhp: number;
  sessionRevenuePhp: number;
  memberships: { at: string; memberName: string; plan: string; amountPhp: number; source: string }[];
  sessions: { at: string; memberName: string; trainerName: string; amountPhp: number }[];
  refunds: { at: string; memberName: string; amountPhp: number; status: string }[];
  newMembers: { at: string; name: string; email: string }[];
  topPlans: { plan: string; count: number; amountPhp: number }[];
  trainerSessions: { trainerName: string; count: number }[];
  trainers: { id: string; name: string }[];
  plans: { id: string; name: string }[];
  exportRows: number;
};

function Bars({ rows }: { rows: { label: string; value: number; display?: string }[] }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <div className="bars" aria-hidden={rows.length === 0}>
      {rows.map((row) => (
        <div className="bar-row" key={row.label}>
          <span>{row.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${(row.value / max) * 100}%` }} /></span>
          <strong>{row.display ?? row.value}</strong>
        </div>
      ))}
    </div>
  );
}

export function AdminReports() {
  const notify = useToast();
  const [preset, setPreset] = useState<(typeof PRESETS)[number]["id"]>("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [trainerId, setTrainerId] = useState("");
  const [planId, setPlanId] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"" | "xlsx" | "csv">("");

  const params = useMemo(() => {
    const search = new URLSearchParams();
    search.set("preset", preset);
    if (preset === "custom") {
      if (from) search.set("from", from);
      if (to) search.set("to", to);
    }
    if (status) search.set("status", status);
    if (trainerId) search.set("trainerId", trainerId);
    if (planId) search.set("planId", planId);
    return search.toString();
  }, [preset, from, to, status, trainerId, planId]);

  useEffect(() => {
    if (preset === "custom" && (!from || !to)) {
      setLoading(false);
      return;
    }
    let stop = false;
    setLoading(true);
    api<Report>(`/admin/reports?${params}`).then((data) => {
      if (stop) return;
      setReport(data);
      setErr("");
    }).catch((error) => {
      if (!stop) setErr(error instanceof Error ? error.message : "Could not load this report.");
    }).finally(() => {
      if (!stop) setLoading(false);
    });
    return () => { stop = true; };
  }, [params, preset, from, to]);

  async function save(kind: "xlsx" | "csv") {
    if (preset === "custom" && (!from || !to)) {
      notify("Choose a start and end date.", "error");
      return;
    }
    setExporting(kind);
    try {
      const count = await download(`/admin/reports/export.${kind}?${params}`);
      const shown = Number.isFinite(count) ? count : report?.exportRows ?? 0;
      notify(`Downloaded ${shown} ${shown === 1 ? "row" : "rows"}.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : "The report could not be downloaded.", "error");
    } finally {
      setExporting("");
    }
  }

  const trainers = report?.trainers || [];
  const plans = report?.plans || [];

  return (
    <div className="page-shell" aria-busy={loading}>
      <PageHeader
        title="Reports"
        description="Money collected, refunds, and sessions. Dates use Philippines time."
        actions={
          <div className="report-actions">
            <button className="btn" type="button" onClick={() => save("xlsx")} disabled={Boolean(exporting) || loading}>
              {exporting === "xlsx" ? "Preparing Excel…" : "Download Excel (.xlsx)"}
            </button>
            <button className="btn secondary" type="button" onClick={() => save("csv")} disabled={Boolean(exporting) || loading}>
              {exporting === "csv" ? "Preparing CSV…" : "Download CSV"}
            </button>
          </div>
        }
      />
      {err ? <div className="flash">{err}</div> : null}
      <div className="filters report-filters">
        <div className="preset-row" role="group" aria-label="Date range">
          {PRESETS.map((item) => (
            <button key={item.id} className={preset === item.id ? "btn" : "btn secondary"} type="button" aria-pressed={preset === item.id} onClick={() => setPreset(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        {preset === "custom" ? (
          <>
            <label className="field"><span>From</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
            <label className="field"><span>To</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
          </>
        ) : null}
        <label className="field">
          <span>Status</span>
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All</option>
            {STATUSES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Trainer</span>
          <select value={trainerId} onChange={(event) => setTrainerId(event.target.value)}>
            <option value="">All</option>
            {trainers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Plan</span>
          <select value={planId} onChange={(event) => setPlanId(event.target.value)}>
            <option value="">All</option>
            {plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </div>
      {report ? <p className="note">{report.label}. {report.exportRows} {report.exportRows === 1 ? "row" : "rows"} in the download.</p> : null}
      {!report && loading ? <SkeletonStats count={4} /> : report ? (
        <div className="stat-grid">
          <StatTile label="Verified payments" value={report.verifiedPayments} hint="Sessions and memberships" />
          <StatTile label="Revenue" value={php(report.revenuePhp)} hint="Memberships and session fees, after refunds sent" />
          <StatTile label="Refunds queued" value={php(report.refundsQueuedPhp)} hint="Still to send" />
          <StatTile label="Refunds sent" value={php(report.refundsSentPhp)} hint="Marked complete" />
        </div>
      ) : null}

      <SectionCard title="Revenue">
        {!report ? <SkeletonList rows={2} /> : report.memberships.length + report.sessions.length === 0 ? (
          <EmptyState title="No revenue in this period" description="Membership and session totals show up when money is recorded." />
        ) : (
          <>
            <Bars rows={[
              { label: "Memberships", value: report.membershipRevenuePhp, display: php(report.membershipRevenuePhp) },
              { label: "Sessions", value: report.sessionRevenuePhp, display: php(report.sessionRevenuePhp) },
            ]} />
            <p className="note">Memberships {php(report.membershipRevenuePhp)} · Sessions {php(report.sessionRevenuePhp)}</p>
          </>
        )}
      </SectionCard>

      <SectionCard title="Refunds">
        {!report ? <SkeletonList rows={2} /> : report.refunds.length === 0 ? (
          <EmptyState title="No refunds in this period" description="Queued and sent refunds show up here." />
        ) : (
          <div className="list-stack">
            {report.refunds.map((row) => (
              <div className="list-row" key={`${row.at}-${row.memberName}-${row.status}`}>
                <div>
                  <strong>{row.memberName}</strong>
                  <div className="muted">{fmt(row.at)}</div>
                </div>
                <StatusChip status={row.status} />
                <strong>{php(row.amountPhp)}</strong>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Appointments by status">
        {!report ? <SkeletonList rows={3} /> : report.appointments.length === 0 ? (
          <EmptyState title="No sessions in this period" description="Status totals appear when a session falls in the dates you picked." />
        ) : (
          <Bars rows={report.appointments.map((row) => ({ label: row.status.replaceAll("_", " "), value: row.count }))} />
        )}
      </SectionCard>

      <SectionCard title="New members">
        {!report ? <SkeletonList rows={2} /> : report.newMembers.length === 0 ? (
          <EmptyState title="No new members in this period" description="People who join in these dates show up here." />
        ) : (
          <div className="list-stack">
            {report.newMembers.map((row) => (
              <div className="list-row" key={`${row.email}-${row.at}`}>
                <div><strong>{row.name}</strong><div className="muted">{row.email}</div></div>
                <span className="muted">{fmt(row.at, "MMM d, yyyy")}</span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard title="Top plans">
        {!report ? <SkeletonList rows={2} /> : report.topPlans.length === 0 ? (
          <EmptyState title="No plans in this period" description="Plan totals appear when a membership is paid or entered by staff." />
        ) : (
          <Bars rows={report.topPlans.map((row) => ({ label: row.plan, value: row.count }))} />
        )}
      </SectionCard>

      <SectionCard title="Trainer sessions">
        {!report ? <SkeletonList rows={2} /> : report.trainerSessions.length === 0 ? (
          <EmptyState title="No trainer sessions in this period" description="Session counts appear when a trainer has an appointment in these dates." />
        ) : (
          <Bars rows={report.trainerSessions.map((row) => ({ label: row.trainerName, value: row.count }))} />
        )}
      </SectionCard>
      <Exports />
    </div>
  );
}

const EXPORTS = [
  { kind: "members", title: "Members", text: "Registration date, contact, and the latest membership.", dated: true, excel: true },
  { kind: "trainers", title: "Trainers", text: "Specialty, contact number, and whether the account is active.", dated: false, excel: false },
  { kind: "appointments", title: "Appointments", text: "Booking, member, trainer, time, and status.", dated: true, excel: false },
  { kind: "attendance", title: "Attendance", text: "Check-in time, method, and the membership snapshot stored at check-in.", dated: true, excel: false },
  { kind: "plans", title: "Plans", text: "Price, duration, and whether the plan is active.", dated: false, excel: false },
] as const;

function Exports() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [ranges, setRanges] = useState<Record<string, { from: string; to: string }>>({});
  const notify = useToast();
  useEffect(() => {
    Promise.all(EXPORTS.map(async (card) => {
      const row = await api<{ count: number }>(`/admin/exports/${card.kind}`);
      return [card.kind, row.count] as const;
    })).then((rows) => setCounts(Object.fromEntries(rows))).catch(() => undefined);
  }, []);
  function query(kind: string) {
    const range = ranges[kind];
    if (!range?.from && !range?.to) return "";
    const params = new URLSearchParams();
    if (range.from) params.set("from", range.from);
    if (range.to) params.set("to", range.to);
    return `?${params.toString()}`;
  }
  async function refresh(kind: string) {
    const row = await api<{ count: number }>(`/admin/exports/${kind}${query(kind)}`);
    setCounts((current) => ({ ...current, [kind]: row.count }));
  }
  return (
    <SectionCard title="Exports">
      <div className="section-grid two">
        {EXPORTS.map((card) => (
          <article className="panel" key={card.kind}>
            <h3>{card.title}</h3>
            <p className="muted">{card.text}</p>
            <p>{counts[card.kind] ?? "—"} {counts[card.kind] === 1 ? "row" : "rows"}</p>
            {card.dated ? (
              <div className="field-grid">
                <label className="field"><span>From</span><input type="date" value={ranges[card.kind]?.from || ""} onChange={(event) => setRanges({ ...ranges, [card.kind]: { from: event.target.value, to: ranges[card.kind]?.to || "" } })} /></label>
                <label className="field"><span>To</span><input type="date" value={ranges[card.kind]?.to || ""} onChange={(event) => setRanges({ ...ranges, [card.kind]: { from: ranges[card.kind]?.from || "", to: event.target.value } })} /></label>
              </div>
            ) : null}
            <div className="row">
              {card.dated ? <button className="btn secondary" type="button" onClick={() => refresh(card.kind).catch((error) => notify(error instanceof Error ? error.message : "Could not count rows", "error"))}>Update count</button> : null}
              <button className="btn secondary" type="button" onClick={() => download(`/admin/exports/${card.kind}/file${query(card.kind)}`).then((count) => notify(`Downloaded ${count} rows.`)).catch((error) => notify(error instanceof Error ? error.message : "The file could not be downloaded.", "error"))}>Download CSV</button>
              {card.excel ? <button className="btn secondary" type="button" onClick={() => download(`/admin/exports/${card.kind}/file${query(card.kind)}${query(card.kind) ? "&" : "?"}format=xlsx`).then((count) => notify(`Downloaded ${count} rows.`)).catch((error) => notify(error instanceof Error ? error.message : "The file could not be downloaded.", "error"))}>Download Excel</button> : null}
            </div>
          </article>
        ))}
      </div>
    </SectionCard>
  );
}
