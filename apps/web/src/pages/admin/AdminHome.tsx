import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { Me } from "../../App";
import { api, php, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip, greeting, useConfirm } from "../../components/ui";

export function AdminHome() {
  const me = useOutletContext<Me>();
  const name = me.fullName?.split(" ")[0] || "Admin";
  const [d, setD] = useState<any>(() => readCache("/admin/dashboard") ?? null);
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const confirmAction = useConfirm();

  function load() {
    return api("/admin/dashboard").then(setD);
  }

  useEffect(() => {
    load().catch((e) => setErr(e instanceof Error ? e.message : "Could not load the dashboard"));
  }, []);

  const reviewing = d?.pendingPreview || [];
  const requests = d?.refundRequests || [];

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
        <StatTile label="Active trainers" value={d.trainers} hint="Available for booking" to="/admin/members" />
        <StatTile label="Payments waiting" value={d.pendingMemberships ?? d.verifying} hint="Package payments for review" to="/admin/payments" />
        <StatTile label="Refunds queued" value={d.queuedRefunds} hint="Waiting to be sent" to="/admin/payments" />
      </div>
      ) : <SkeletonStats count={4} />}
      <div className="section-grid">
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
      </div>
      <SectionCard title="Refund requests">
        {!d ? <SkeletonList rows={3} /> : requests.length === 0 ? (
          <EmptyState title="No refund requests" description="Members submit a reason and payout account from their home page." />
        ) : (
          <div className="list-stack">
            {requests.map((row: any) => (
              <article className="list-row" key={row.id} style={{ alignItems: "flex-start" }}>
                <div className="session-main">
                  <div className="session-head">
                    <strong>Owed to {row.member.fullName || row.member.email}</strong>
                    <StatusChip status={row.status} />
                  </div>
                  <div className="muted">{php(row.amountPhp)} · {row.membership.plan.name} · Why: {row.reason}</div>
                  {openId === row.id ? (
                    <div style={{ marginTop: 10 }}>
                      <p><strong>Reason.</strong> {row.reason}</p>
                      <p><strong>Account.</strong> {row.accountDetails}</p>
                      {row.denyNote ? <p className="muted">Note sent to the member: {row.denyNote}</p> : null}
                      {row.status === "pending" ? (
                        <div className="row">
                          <button className="btn success" type="button" onClick={() => confirmAction({
                            title: "Approve refund",
                            message: `Are you sure you want to approve this refund of ${php(row.amountPhp)}? The package will end and the amount will be queued. Send the money to the account shown here. Enter your password to continue.`,
                            confirmLabel: "Approve",
                            tone: "success",
                            password: true,
                            success: "Refund approved",
                            run: async (_reason, password) => {
                              await api(`/admin/refund-requests/${row.id}/approve`, { method: "POST", body: JSON.stringify({ password }) });
                              setOpenId(row.id);
                              await load();
                            },
                          })}>Approve</button>
                          <button className="btn danger" type="button" onClick={() => confirmAction({
                            title: "Deny refund",
                            message: "Are you sure you want to deny this refund request? The package stays in place. Enter your password to continue.",
                            confirmLabel: "Deny",
                            tone: "danger",
                            reason: true,
                            password: true,
                            success: "Refund denied",
                            run: async (note, password) => {
                              await api(`/admin/refund-requests/${row.id}/deny`, {
                                method: "POST",
                                body: JSON.stringify({ reason: note || undefined, password }),
                              });
                              setOpenId(row.id);
                              await load();
                            },
                          })}>Deny</button>
                        </div>
                      ) : (
                        <p className="muted">{row.status === "approved" ? "Use the account details above to send the refund." : "This request was denied."}</p>
                      )}
                    </div>
                  ) : null}
                </div>
                <button className="btn secondary" type="button" onClick={() => setOpenId((current) => current === row.id ? null : row.id)}>
                  {openId === row.id ? "Hide" : "Review"}
                </button>
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
