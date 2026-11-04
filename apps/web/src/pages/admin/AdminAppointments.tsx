import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonTable, StatusChip, useConfirm } from "../../components/ui";

export function AdminAppointments() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/admin/appointments") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/appointments") !== undefined);
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    setRows(await api<any[]>("/admin/appointments"));
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  return (
    <div className="page-shell">
      <PageHeader
        title="Appointments"
        description="Session payments are reviewed by the trainer. Cancel a future session here when the gym needs to step in."
      />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="Schedule">
        {!ready ? <SkeletonTable rows={5} cols={6} /> : rows.length === 0 ? (
          <EmptyState title="No appointments" description="Member bookings will appear here." />
        ) : (
          <table>
            <thead>
              <tr><th>When</th><th>Member</th><th>Trainer</th><th>Purpose</th><th>Goal</th><th>Payment</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{fmt(row.startsAt)}</td>
                  <td>{row.member.fullName || row.member.email}</td>
                  <td>{row.trainer.profile.fullName || row.trainer.profile.email}</td>
                  <td>{row.purpose}{row.notes ? ` · ${row.notes}` : ""}</td>
                  <td>{row.memberGoal}</td>
                  <td>{php(row.payment?.amountPhp || 0)} <StatusChip status={row.payment?.status || row.status} /></td>
                  <td>
                    {["completed", "cancelled", "expired", "no_show"].includes(row.status) ? (
                      <StatusChip status={row.status} />
                    ) : (
                      <button className="btn danger" onClick={() => confirmAction({
                        title: "Cancel session",
                        message: "Are you sure you want to cancel this session?",
                        confirmLabel: "Cancel session",
                        tone: "danger",
                        success: "Session cancelled",
                        run: async () => {
                          try { await api(`/admin/appointments/${row.id}/cancel`, { method: "POST" }); await load(); }
                          catch (e) {
                            const message = e instanceof Error ? e.message : "Cancel failed";
                            setErr(message);
                            throw new Error(message);
                          }
                        },
                      })}>Cancel</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
    </div>
  );
}
