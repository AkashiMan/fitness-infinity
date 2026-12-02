import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Me } from "../../App";
import { api, readCache } from "../../lib/api";
import { clockRange, fmt, sessionStatusLabel } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip, greeting } from "../../components/ui";

export function TrainerHome() {
  const me = useOutletContext<Me>();
  const name = me.fullName?.split(" ")[0] || "Trainer";
  const [d, setD] = useState<any>(() => readCache("/trainer/overview") ?? null);
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/trainer/appointments") ?? []);
  const [notes, setNotes] = useState<any[]>(() => readCache<any[]>("/trainer/announcements") ?? []);
  const [notesReady, setNotesReady] = useState(() => readCache("/trainer/announcements") !== undefined);
  useEffect(() => {
    api("/trainer/overview").then(setD).catch(() => undefined);
    api<any[]>("/trainer/appointments").then(setRows).catch(() => undefined);
    api<any[]>("/trainer/announcements").then((next) => { setNotes(next); setNotesReady(true); }).catch(() => setNotesReady(true));
  }, []);
  const waiting = rows.filter((row) => row.status === "verifying");
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const todaySessions = rows.filter((row) => {
    const key = new Date(row.startsAt).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    return key === todayKey && !["cancelled", "expired"].includes(row.status);
  });
  const today = new Date().toLocaleDateString("en-US", { timeZone: "Asia/Manila", weekday: "long", day: "numeric", month: "long" });
  const shift = d?.trainer ? `${d.trainer.shiftStart}–${d.trainer.shiftEnd}` : "—";

  return (
    <div className="page-shell">
      <PageHeader kicker={greeting()} title={name} description={today} actions={<Link className="btn" to="/trainer/appointments">View Sessions</Link>} />
      {!d ? <SkeletonStats count={3} /> : (
      <div className="stat-grid">
        <StatTile label="Upcoming sessions" value={d ? d.upcoming : "—"} hint="You already approved" to="/trainer/appointments" />
        <StatTile label="Payments to review" value={d ? d.pendingApproval : "—"} hint="Session proofs from members" to="/trainer/appointments" />
        <StatTile label="Booking Hours" value={shift} hint="Members book inside your windows" to="/trainer/availability" />
      </div>
      )}
      <div className="section-grid two">
        <SectionCard title="Today's Schedule" action={<Link className="section-link" to="/trainer/appointments">View Sessions</Link>}>
          {!d && rows.length === 0 ? <SkeletonList rows={3} /> : todaySessions.length === 0 ? (
            <EmptyState title="No sessions today" description="Approved and pending sessions for today will show up here." />
          ) : (
            <div className="list-stack">
              {todaySessions.map((row) => (
                <div className="list-row" key={row.id}>
                  <div className="session-main">
                    <div className="session-head">
                      <strong>{row.member.fullName || row.member.email}</strong>
                      <StatusChip status={sessionStatusLabel(row.status, row.startsAt)} />
                    </div>
                    <div className="muted">{fmt(row.startsAt)} – {fmt(row.endsAt, "h:mm a")}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
        <SectionCard title="Payment Approvals">
          {!d && rows.length === 0 ? <SkeletonList rows={2} /> : waiting.length === 0 ? (
            <EmptyState title="Nothing waiting" description="Session payments members submit will appear here." />
          ) : (
            <div className="list-stack">
              {waiting.map((row) => (
                <div className="list-row" key={row.id}>
                  <div className="session-main">
                    <div className="session-head">
                      <strong>{row.member.fullName || row.member.email}</strong>
                      <StatusChip status={sessionStatusLabel(row.status, row.startsAt)} />
                    </div>
                    <div className="muted">{fmt(row.startsAt)} – {fmt(row.endsAt, "h:mm a")}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
      <SectionCard title="Gym Notices">
        {!notesReady ? <SkeletonList rows={2} /> : notes.length === 0 ? (
          <EmptyState title="No gym notices" description="Notes from the gym will show up here." />
        ) : (
          <div className="list-stack">
            {notes.map((note) => (
              <article className="list-row" key={note.id}>
                <div>
                  <strong>{note.title}</strong>
                  <p className="muted">{note.body}</p>
                </div>
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
