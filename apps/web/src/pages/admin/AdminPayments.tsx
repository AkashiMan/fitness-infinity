import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { pesoCents } from "../../lib/emergencyShare";
import { fmt } from "../../lib/time";
import { EmptyState, Modal, PageHeader, QrImage, SectionCard, SkeletonList, SkeletonTable, StatusChip, useConfirm } from "../../components/ui";

export function AdminPayments() {
  const [memberships, setMemberships] = useState<any[]>(() => readCache<any[]>("/admin/memberships") ?? []);
  const [payments, setPayments] = useState<any[]>(() => readCache<any[]>("/admin/payments") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/memberships") !== undefined && readCache("/admin/payments") !== undefined);
  const [requests, setRequests] = useState<any[]>([]);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [denyNote, setDenyNote] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [gym, setGym] = useState<any>(null);
  const [rules, setRules] = useState<any>(null);
  const [accountName, setAccountName] = useState("");
  const [fee, setFee] = useState("");
  const [hours, setHours] = useState("");
  const [noShow, setNoShow] = useState("");
  const [msg, setMsg] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    const [plans, txs, cancellations, site, settings] = await Promise.all([
      api<any[]>("/admin/memberships"),
      api<any[]>("/admin/payments"),
      api<any[]>("/admin/cancellation-requests"),
      api<any>("/admin/site"),
      api<any>("/admin/settings"),
    ]);
    setMemberships(plans);
    setPayments(txs);
    setRequests(cancellations);
    setGym(site);
    setRules(settings);
    setAccountName(site.paymentAccountName || "");
    setFee(String(settings.sessionFeePhp ?? ""));
    setHours(String(settings.cancellationRefundHours ?? ""));
    setNoShow(String(settings.noShowRefundPercent ?? ""));
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  const waiting = memberships.filter((row) => row.status === "pending" && row.proofStoragePath);
  const review = requests.find((row) => row.id === reviewId) || null;
  const refunds = [
    ...payments.filter((row) => row.refund).map((row) => ({
      id: row.refund.id,
      name: row.member.fullName || row.member.email,
      amountPhp: row.refund.amountPhp,
      reason: row.refund.reason,
      reference: row.reference,
      duplicate: Boolean(row.duplicateReference || row.duplicateProof),
      status: row.refund.status,
      createdAt: row.refund.createdAt,
    })),
    ...memberships.filter((row) => row.refund).map((row) => ({
      id: row.refund.id,
      name: row.member.fullName || row.member.email,
      amountPhp: row.refund.amountPhp,
      reason: row.refund.reason,
      reference: row.reference,
      duplicate: Boolean(row.duplicateReference || row.duplicateProof),
      status: row.refund.status,
      createdAt: row.refund.createdAt,
    })),
  ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  return (
    <div className="page-shell page-fill">
      <PageHeader
        title="Payments and refunds"
        description="Proof photos wait here. Session payments are reviewed by the trainer."
      />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      <PaymentSetup
        gym={gym}
        rules={rules}
        accountName={accountName}
        fee={fee}
        hours={hours}
        noShow={noShow}
        setAccountName={setAccountName}
        setFee={setFee}
        setHours={setHours}
        setNoShow={setNoShow}
        onSaved={(text) => { setMsg(text); setErr(""); }}
        onError={(text) => setErr(text)}
        reload={load}
      />
      <SectionCard title="Membership payments">
        {!ready ? <SkeletonTable rows={4} cols={5} /> : waiting.length === 0 ? (
          <EmptyState title="Nothing to review" description="Members submit a payment proof from Packages." />
        ) : (
          <div className="data-scroll">
          <table>
            <thead><tr><th>Member</th><th>Package</th><th>Transaction reference number</th><th>Proof</th><th></th></tr></thead>
            <tbody>
              {waiting.map((row) => (
                <tr key={row.id}>
                  <td>{row.member.fullName || row.member.email}</td>
                  <td>{row.plan.name} · {php(row.plan.pricePhp)}</td>
                  <td>{row.reference || "—"}{row.duplicateReference || row.duplicateProof ? <div className="flash">Duplicate</div> : null}</td>
                  <td>{row.proofUrl ? <a href={row.proofUrl} target="_blank" rel="noreferrer">Open proof</a> : "—"}</td>
                  <td className="row">
                    <button className="btn success" onClick={() => confirmAction({
                      title: "Approve payment",
                      message: "Are you sure you want to approve this payment? Enter your password to continue.",
                      confirmLabel: "Approve",
                      tone: "success",
                      success: "Payment approved",
                      password: true,
                      run: async (_reason, password) => {
                        await api(`/admin/memberships/${row.id}/verify`, { method: "POST", body: JSON.stringify({ password }) });
                        await load();
                      },
                    })}>Verify</button>
                    <button className="btn danger" onClick={() => confirmAction({
                      title: "Reject payment",
                      message: "Are you sure you want to reject this payment? Enter your password to continue.",
                      confirmLabel: "Reject",
                      tone: "danger",
                      reason: true,
                      password: true,
                      success: "Payment rejected",
                      run: async (reason, password) => {
                        await api(`/admin/memberships/${row.id}/reject`, { method: "POST", body: JSON.stringify({ reason: reason || undefined, password }) });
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
      <SectionCard title="Cancellation requests">
        {!ready ? <SkeletonList rows={2} /> : requests.length === 0 ? (
          <EmptyState title="No cancellation requests" description="An emergency cancellation inside the refund window waits here." />
        ) : (
          <div className="data-scroll">
            <div className="list-stack">
              {requests.map((row) => (
                <div className="list-row" key={row.id}>
                  <div>
                    <strong>{row.member.fullName || row.member.email}</strong>
                    <div className="muted">{fmt(row.appointment.startsAt)} · {row.reason}</div>
                    <div className="muted">Refund {pesoCents(row.refundAmountPhp)} · Trainer share {pesoCents(row.trainerSharePhp)}</div>
                  </div>
                  <div className="row">
                    <StatusChip status={row.status} />
                    {row.status === "pending" ? (
                      <button className="btn" type="button" onClick={() => { setReviewId(row.id); setDenyNote(""); setPassword(""); }}>Review</button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </SectionCard>
      <Modal
        open={Boolean(review)}
        title="Cancellation request"
        onClose={() => { setReviewId(null); setPassword(""); }}
        dirty={denyNote.trim().length > 0 || password.trim().length > 0}
        footer={review?.status === "pending" ? (
          <>
            <button className="btn success" type="button" disabled={!password.trim()} onClick={async () => {
              if (!review) return;
              try {
                await api(`/admin/cancellation-requests/${review.id}/approve`, { method: "POST", body: JSON.stringify({ password }) });
                setReviewId(null);
                setPassword("");
                setErr("");
                await load();
              } catch (e) {
                setErr(e instanceof Error ? e.message : "Could not approve");
              }
            }}>Approve</button>
            <button className="btn danger" type="button" disabled={!password.trim()} onClick={async () => {
              if (!review) return;
              try {
                await api(`/admin/cancellation-requests/${review.id}/deny`, {
                  method: "POST",
                  body: JSON.stringify({ denyNote: denyNote.trim() || undefined, password }),
                });
                setReviewId(null);
                setDenyNote("");
                setPassword("");
                setErr("");
                await load();
              } catch (e) {
                setErr(e instanceof Error ? e.message : "Could not deny");
              }
            }}>Deny</button>
          </>
        ) : (
          <button className="btn secondary" type="button" onClick={() => setReviewId(null)}>Close</button>
        )}
      >
        {review ? (
          <>
            <p>{review.member.fullName || review.member.email}</p>
            <p className="muted">{fmt(review.appointment.startsAt)}</p>
            <p>{review.reason}</p>
            <p>Refund {pesoCents(review.refundAmountPhp)}. Trainer share {pesoCents(review.trainerSharePhp)}.</p>
            {review.status === "pending" ? (
              <>
                <label className="field">
                  <span>Your password</span>
                  <input type="password" autoComplete="current-password" value={password} placeholder="Enter your password" onChange={(event) => setPassword(event.target.value)} />
                </label>
                <label className="field">
                  <span>Deny note</span>
                  <textarea value={denyNote} maxLength={300} onChange={(e) => setDenyNote(e.target.value)} />
                </label>
              </>
            ) : null}
          </>
        ) : null}
      </Modal>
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
                  {row.reference ? <div className="muted">Payment reference {row.reference}</div> : null}
                  {row.duplicate ? <div className="flash">Duplicate</div> : null}
                </div>
                <div className="row">
                  <StatusChip status={row.status} />
                  {row.status === "queued" ? (
                    <button className="btn" onClick={() => confirmAction({
                      title: "Mark refund sent",
                      message: "Are you sure you want to mark this refund as sent? Enter your password to continue.",
                      confirmLabel: "Mark sent",
                      tone: "primary",
                      password: true,
                      success: "Refund marked sent",
                      run: async (_reason, password) => {
                        await api(`/admin/refunds/${row.id}/sent`, { method: "POST", body: JSON.stringify({ password }) });
                        await load();
                      },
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

function siteText(settings: any, paymentAccountName: string) {
  return {
    heroTitle: settings?.heroTitle ?? null,
    heroSubtitle: settings?.heroSubtitle ?? null,
    aboutText: settings?.aboutText ?? null,
    address: settings?.address ?? null,
    phone: settings?.phone ?? null,
    email: settings?.email ?? null,
    openingHours: settings?.openingHours ?? null,
    facebookUrl: settings?.facebookUrl ?? null,
    instagramUrl: settings?.instagramUrl ?? null,
    mapUrl: settings?.mapUrl ?? null,
    paymentAccountName,
  };
}

function PaymentSetup({
  gym, rules, accountName, fee, hours, noShow,
  setAccountName, setFee, setHours, setNoShow, onSaved, onError, reload,
}: {
  gym: any;
  rules: any;
  accountName: string;
  fee: string;
  hours: string;
  noShow: string;
  setAccountName: (value: string) => void;
  setFee: (value: string) => void;
  setHours: (value: string) => void;
  setNoShow: (value: string) => void;
  onSaved: (text: string) => void;
  onError: (text: string) => void;
  reload: () => Promise<void>;
}) {
  async function upload(path: string, file: File) {
    const body = new FormData();
    body.append("file", file);
    await api(path, { method: "POST", body });
    onSaved("QR uploaded");
    await reload();
  }
  return (
    <>
      <SectionCard title="Payment QR codes">
        <div className="section-grid two">
          <div>
            <h3>Membership QR</h3>
            <QrImage src={rules?.membershipQrUrl} alt="Membership QR" empty="Upload your gym's real payment QR" />
            <input type="file" accept="image/*" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload("/admin/settings/membership-qr", file).catch((error) => onError(error instanceof Error ? error.message : "Could not upload the QR image"));
            }} />
          </div>
          <div>
            <h3>Session QR</h3>
            <QrImage src={rules?.sessionQrUrl || rules?.qrUrl} alt="Gym session QR" empty="Upload the gym session QR" />
            <input type="file" accept="image/*" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload("/admin/settings/qr", file).catch((error) => onError(error instanceof Error ? error.message : "Could not upload the QR image"));
            }} />
          </div>
        </div>
        <label className="field">
          <span>Payment account name</span>
          <input value={accountName} onChange={(event) => setAccountName(event.target.value)} />
        </label>
        <button className="btn" type="button" onClick={() => {
          api("/admin/site", { method: "PATCH", body: JSON.stringify(siteText(gym?.settings, accountName)) })
            .then(() => onSaved("Account name saved"))
            .catch((error) => onError(error instanceof Error ? error.message : "Could not save the account name"));
        }}>Save account name</button>
      </SectionCard>
      <SectionCard title="Payment rules">
        <div className="field-grid">
          <label className="field"><span>Session fee</span><input type="number" value={fee} onChange={(event) => setFee(event.target.value)} /></label>
          <label className="field"><span>Cancellation hours</span><input type="number" value={hours} onChange={(event) => setHours(event.target.value)} /></label>
          <label className="field"><span>No-show percent</span><input type="number" value={noShow} onChange={(event) => setNoShow(event.target.value)} /></label>
        </div>
        <button className="btn" type="button" onClick={() => {
          api("/admin/settings", {
            method: "PATCH",
            body: JSON.stringify({
              sessionFeePhp: Number(fee),
              cancellationRefundHours: Number(hours),
              noShowRefundPercent: Number(noShow),
              emergencyTrainerSharePercent: rules?.emergencyTrainerSharePercent ?? 0,
            }),
          }).then(() => onSaved("Payment rules saved")).catch((error) => onError(error instanceof Error ? error.message : "Could not save the payment rules"));
        }}>Save payment rules</button>
      </SectionCard>
    </>
  );
}
