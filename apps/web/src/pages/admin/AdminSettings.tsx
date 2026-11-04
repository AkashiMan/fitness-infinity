import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { EmptyState, PageHeader, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

export function AdminSettings() {
  const cached = readCache<any>("/admin/settings");
  const [ready, setReady] = useState(cached !== undefined);
  const [fee, setFee] = useState(cached ? String(cached.sessionFeePhp) : "");
  const [hours, setHours] = useState(cached ? String(cached.cancellationRefundHours ?? 24) : "");
  const [percent, setPercent] = useState(cached ? String(cached.noShowRefundPercent ?? 25) : "");
  const [sessionQr, setSessionQr] = useState<string | null>(cached?.sessionQrUrl ?? null);
  const [membershipQr, setMembershipQr] = useState<string | null>(cached?.membershipQrUrl ?? null);
  const [msg, setMsg] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    const s = await api<any>("/admin/settings");
    setFee(String(s.sessionFeePhp));
    setHours(String(s.cancellationRefundHours ?? 24));
    setPercent(String(s.noShowRefundPercent ?? 25));
    setSessionQr(s.sessionQrUrl);
    setMembershipQr(s.membershipQrUrl);
    setReady(true);
  }
  useEffect(() => { load().catch(() => setReady(true)); }, []);

  async function upload(path: string, file: File, which: "session" | "membership") {
    const body = new FormData();
    body.append("file", file);
    const json = await api<any>(path, { method: "POST", body });
    if (which === "session") setSessionQr(json.sessionQrUrl || json.qrUrl);
    else setMembershipQr(json.membershipQrUrl);
    setMsg("QR uploaded");
  }

  return (
    <div className="page-shell">
      <PageHeader title="Payment settings" description="Membership QR is for packages. Session QR is the fallback when a trainer has not uploaded their own." />
      {msg ? <div className="okmsg">{msg}</div> : null}
      <SectionCard title="Session fee and refunds">
        {!ready ? <SkeletonText lines={4} /> : (
        <>
        <p className="muted">Current session fee {php(fee)}. A cancellation at least {hours} hours before the start is refunded in full. A no-show refunds {percent}%.</p>
        <div className="row">
          <label className="field"><span>Session fee PHP</span><input type="number" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
          <label className="field"><span>Refund hours</span><input type="number" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
          <label className="field"><span>No-show percent</span><input type="number" value={percent} onChange={(e) => setPercent(e.target.value)} /></label>
        </div>
        <button className="btn" onClick={() => confirmAction({
          title: "Save settings",
          message: "Are you sure you want to save these settings?",
          confirmLabel: "Save",
          tone: "primary",
          success: "Settings saved",
          run: async () => {
            await api("/admin/settings", {
              method: "PATCH",
              body: JSON.stringify({
                sessionFeePhp: Number(fee),
                cancellationRefundHours: Number(hours),
                noShowRefundPercent: Number(percent),
              }),
            });
            setMsg("Settings saved");
          },
        })}>Save settings</button>
        </>
        )}
      </SectionCard>
      <SectionCard title="Membership QR">
        {!ready ? <SkeletonText lines={3} /> : membershipQr ? <img className="qr" src={membershipQr} alt="Membership QR" /> : <EmptyState title="No membership QR" description="Members scan this when they buy a package." />}
        <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload("/admin/settings/membership-qr", file, "membership"); }} />
      </SectionCard>
      <SectionCard title="Session QR">
        {!ready ? <SkeletonText lines={3} /> : sessionQr ? <img className="qr" src={sessionQr} alt="Session QR" /> : <EmptyState title="No session QR" description="Used when the trainer has not uploaded a personal QR." />}
        <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload("/admin/settings/qr", file, "session"); }} />
      </SectionCard>
    </div>
  );
}
