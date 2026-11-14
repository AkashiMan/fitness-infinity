import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList, StatusChip, useConfirm } from "../../components/ui";

export function TrainerAppointments() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/trainer/appointments") ?? []);
  const [err, setErr] = useState("");
  const [loaded, setLoaded] = useState(() => readCache("/trainer/appointments") !== undefined);
  const confirmAction = useConfirm();
  async function load() {
    setRows(await api<any[]>("/trainer/appointments"));
    setLoaded(true);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  async function act(path: string, approve?: boolean, reason?: string) {
    try {
      await api(path, {
        method: "POST",
        body: approve === undefined ? undefined : JSON.stringify({ approve, reason: approve ? undefined : reason || undefined }),
      });
      setErr("");
      await load();
    }
    catch (e) {
      const message = e instanceof Error ? e.message : "Failed";
      setErr(message);
      throw new Error(message);
    }
  }

  return (
    <div className="page-shell">
      <PageHeader kicker="Sessions" title="Appointments" description="Review the member's session payment. After you verify it, complete the session or mark a no-show." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="Sessions">
        {!loaded ? (
          <SkeletonList rows={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="No appointments" description="Member bookings assigned to you will appear here." />
        ) : (
          <div className="data-scroll">
          <div className="list-stack">
            {rows.map((a) => (
              <article className="list-row session-card" key={a.id}>
                <div className="session-main">
                  <div className="session-head">
                    <strong>{fmt(a.startsAt)}</strong>
                    <StatusChip status={a.status} />
                  </div>
                  <p className="muted">{a.member.fullName || a.member.email} · {a.purpose} · goal {a.memberGoal}</p>
                  <p className="muted">Payment {a.payment?.status} · {php(a.payment?.amountPhp || 0)}{a.payment?.reference ? ` · Transaction reference number ${a.payment.reference}` : ""}</p>
                  {a.maya?.status === "paid" ? <p className="muted">Paid with Maya · {a.maya.requestReference}. No proof photo.</p> : a.proofUrl ? <p><a href={a.proofUrl} target="_blank" rel="noreferrer">Open payment proof</a></p> : null}
                  <div className="row">
                    {a.status === "verifying" ? (
                      <>
                        <button className="btn success" onClick={() => confirmAction({
                          title: "Verify payment",
                          message: "Are you sure you want to approve this payment?",
                          confirmLabel: "Verify",
                          tone: "success",
                          success: "Payment verified",
                          run: () => act(`/trainer/appointments/${a.id}/review`, true),
                        })}>Verify payment</button>
                        <button className="btn danger" onClick={() => confirmAction({
                          title: "Reject payment",
                          message: "Are you sure you want to reject this payment?",
                          confirmLabel: "Reject",
                          tone: "danger",
                          reason: true,
                          success: "Payment rejected",
                          run: (reason) => act(`/trainer/appointments/${a.id}/review`, false, reason),
                        })}>Reject payment</button>
                      </>
                    ) : null}
                    {a.status === "approved" ? (
                      <>
                        <button className="btn" onClick={() => confirmAction({
                          title: "Complete session",
                          message: "Are you sure you want to mark this session as completed?",
                          confirmLabel: "Complete",
                          tone: "success",
                          success: "Session completed",
                          run: () => act(`/trainer/appointments/${a.id}/complete`),
                        })}>Complete</button>
                        <button className="btn secondary" onClick={() => confirmAction({
                          title: "Mark no-show",
                          message: "Are you sure you want to mark this session as a no-show?",
                          confirmLabel: "Mark no-show",
                          tone: "danger",
                          success: "No-show recorded",
                          run: () => act(`/trainer/appointments/${a.id}/no-show`),
                        })}>Mark no-show</button>
                      </>
                    ) : null}
                    {!["completed", "cancelled", "expired", "no_show"].includes(a.status) ? (
                      <button className="btn danger" onClick={() => confirmAction({
                        title: "Cancel session",
                        message: "Are you sure you want to cancel this session?",
                        confirmLabel: "Cancel session",
                        tone: "danger",
                        success: "Session cancelled",
                        run: () => act(`/trainer/appointments/${a.id}/cancel`),
                      })}>Cancel</button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
