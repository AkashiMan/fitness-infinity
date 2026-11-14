import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonList, SkeletonTable, StatusChip, useConfirm } from "../../components/ui";

export function AdminPayments() {
  const [memberships, setMemberships] = useState<any[]>(() => readCache<any[]>("/admin/memberships") ?? []);
  const [payments, setPayments] = useState<any[]>(() => readCache<any[]>("/admin/payments") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/memberships") !== undefined && readCache("/admin/payments") !== undefined);
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    const [plans, txs] = await Promise.all([api<any[]>("/admin/memberships"), api<any[]>("/admin/payments")]);
    setMemberships(plans);
    setPayments(txs);
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  const waiting = memberships.filter((row) => row.status === "pending" && row.proofStoragePath && !(row.maya && ["pending", "paid"].includes(row.maya.status)));
  const paidMaya = memberships.filter((row) => row.maya?.status === "paid");
  const refunds = [
    ...payments.filter((row) => row.refund).map((row) => ({
      id: row.refund.id,
      name: row.member.fullName || row.member.email,
      amountPhp: row.refund.amountPhp,
      reason: row.refund.reason,
      status: row.refund.status,
      createdAt: row.refund.createdAt,
    })),
    ...memberships.filter((row) => row.refund).map((row) => ({
      id: row.refund.id,
      name: row.member.fullName || row.member.email,
      amountPhp: row.refund.amountPhp,
      reason: row.refund.reason,
      status: row.refund.status,
      createdAt: row.refund.createdAt,
    })),
  ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return (
    <div className="page-shell page-fill">
      <PageHeader
        title="Payments and refunds"
        description="Maya membership payments start on their own. Proof photos still wait here. Session payments are reviewed by the trainer."
      />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="Membership payments">
        {!ready ? <SkeletonTable rows={4} cols={5} /> : waiting.length === 0 ? (
          <EmptyState title="Nothing to review" description="Members submit a transaction reference number and proof from Packages." />
        ) : (
          <div className="data-scroll">
          <table>
            <thead><tr><th>Member</th><th>Package</th><th>Transaction reference number</th><th>Proof</th><th></th></tr></thead>
            <tbody>
              {waiting.map((row) => (
                <tr key={row.id}>
                  <td>{row.member.fullName || row.member.email}</td>
                  <td>{row.plan.name} · {php(row.plan.pricePhp)}</td>
                  <td>{row.reference || "—"}</td>
                  <td>{row.proofUrl ? <a href={row.proofUrl} target="_blank" rel="noreferrer">Open proof</a> : row.maya ? "Maya" : "—"}</td>
                  <td className="row">
                    <button className="btn success" onClick={() => confirmAction({
                      title: "Approve payment",
                      message: "Are you sure you want to approve this payment?",
                      confirmLabel: "Approve",
                      tone: "success",
                      success: "Payment approved",
                      run: async () => { await api(`/admin/memberships/${row.id}/verify`, { method: "POST" }); await load(); },
                    })}>Verify</button>
                    <button className="btn danger" onClick={() => confirmAction({
                      title: "Reject payment",
                      message: "Are you sure you want to reject this payment?",
                      confirmLabel: "Reject",
                      tone: "danger",
                      reason: true,
                      success: "Payment rejected",
                      run: async (reason) => {
                        await api(`/admin/memberships/${row.id}/reject`, { method: "POST", body: JSON.stringify({ reason: reason || undefined }) });
                        await load();
                      },
                    })}>Reject</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </SectionCard>
      {paidMaya.length > 0 ? (
        <SectionCard title="Paid with Maya">
          <div className="data-scroll">
            <table>
              <thead><tr><th>Member</th><th>Package</th><th>Transaction reference number</th><th>Proof</th></tr></thead>
              <tbody>
                {paidMaya.map((row) => (
                  <tr key={row.id}>
                    <td>{row.member.fullName || row.member.email}</td>
                    <td>{row.plan.name} · {php(row.plan.pricePhp)}</td>
                    <td>{row.maya.requestReference}</td>
                    <td>—</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      ) : null}
      <SectionCard title="Refunds">
        {!ready ? <SkeletonList rows={3} /> : refunds.length === 0 ? (
          <EmptyState title="No refunds" description="Refunded packages, cancelled sessions, and no-shows that qualify will queue a refund here." />
        ) : (
          <div className="data-scroll">
          <div className="list-stack">
            {refunds.map((row) => (
              <div className="list-row" key={row.id}>
                <div>
                  <strong>Owed to {row.name}</strong>
                  <div className="muted">{php(row.amountPhp)} · Why: {row.reason}</div>
                </div>
                <div className="row">
                  <StatusChip status={row.status} />
                  {row.status === "queued" ? (
                    <button className="btn" onClick={() => confirmAction({
                      title: "Mark refund sent",
                      message: "Are you sure you want to mark this refund as sent?",
                      confirmLabel: "Mark sent",
                      tone: "primary",
                      success: "Refund marked sent",
                      run: async () => { await api(`/admin/refunds/${row.id}/sent`, { method: "POST" }); await load(); },
                    })}>Mark sent</button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
