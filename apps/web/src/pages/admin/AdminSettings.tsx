import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { pesoCents, splitEmergencyFee } from "../../lib/emergencyShare";
import { PageHeader, QrImage, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

function emergencyExample(fee: string, share: string) {
  const feeN = Number(fee);
  const shareN = Number(share);
  if (!Number.isFinite(feeN) || !Number.isInteger(shareN) || shareN < 0 || shareN > 100) {
    return "Enter a whole percent from 0 to 100.";
  }
  const split = splitEmergencyFee(feeN, shareN);
  return `On a ${php(feeN)} session: trainer ${pesoCents(split.trainerSharePhp)}, member refund ${pesoCents(split.refundAmountPhp)}`;
}

export function AdminSettings() {
  const cached = readCache<any>("/admin/settings");
  const [ready, setReady] = useState(cached !== undefined);
  const [fee, setFee] = useState(cached ? String(cached.sessionFeePhp) : "");
  const [hours, setHours] = useState(cached ? String(cached.cancellationRefundHours ?? 24) : "");
  const [percent, setPercent] = useState(cached ? String(cached.noShowRefundPercent ?? 25) : "");
  const [share, setShare] = useState(cached ? String(cached.emergencyTrainerSharePercent ?? 0) : "0");
  const [sessionQr, setSessionQr] = useState<string | null>(cached?.sessionQrUrl ?? null);
  const [membershipQr, setMembershipQr] = useState<string | null>(cached?.membershipQrUrl ?? null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();

  async function load() {
    const s = await api<any>("/admin/settings");
    setFee(String(s.sessionFeePhp));
    setHours(String(s.cancellationRefundHours ?? 24));
    setPercent(String(s.noShowRefundPercent ?? 25));
    setShare(String(s.emergencyTrainerSharePercent ?? 0));
    setSessionQr(s.sessionQrUrl);
    setMembershipQr(s.membershipQrUrl);
    setReady(true);
  }
  useEffect(() => { load().catch(() => setReady(true)); }, []);

  async function upload(path: string, file: File, which: "session" | "membership") {
    setErr("");
    setMsg("");
    try {
      const body = new FormData();
      body.append("file", file);
      const json = await api<any>(path, { method: "POST", body });
      const url = which === "session" ? json.sessionQrUrl || json.qrUrl : json.membershipQrUrl;
      if (!url) {
        setErr("The QR image has no public address. Check the storage bucket.");
        return;
      }
      if (which === "session") setSessionQr(url);
      else setMembershipQr(url);
      setMsg("QR uploaded");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not upload the QR image");
    }
  }

  return (
    <div className="page-shell">
      <PageHeader title="Payment settings" description="Membership QR is for packages. Session QR is the fallback when a trainer has not uploaded their own." />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      <div className="section-grid two">
      <SectionCard title="Session fee and refunds">
        {!ready ? <SkeletonText lines={4} /> : (
        <>
        <p className="muted">Session fee (per 1-hour booking) is {php(fee)}. Cancel at least {hours} hours before the start and the member is owed the full fee. A no-show means the member is owed {percent}% of the fee.</p>
        <div className="field-grid">
          <label className="field"><span>Session fee (per 1-hour booking)</span><input type="number" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
          <label className="field"><span>Hours before start for a full refund</span><input type="number" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
          <label className="field"><span>No-show refund percent</span><input type="number" value={percent} onChange={(e) => setPercent(e.target.value)} /></label>
          <label className="field">
            <span>Trainer share on emergency cancellations (%)</span>
            <input type="number" min={0} max={100} step={1} value={share} onChange={(e) => setShare(e.target.value)} />
            <span className="field-help">{emergencyExample(fee, share)}</span>
          </label>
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
                emergencyTrainerSharePercent: Number(share),
              }),
            });
            setMsg("Settings saved");
          },
        })}>Save settings</button>
        </>
        )}
      </SectionCard>
      <div className="qr-stack">
      <SectionCard title="Membership QR">
        {!ready ? <SkeletonText lines={3} /> : <QrImage src={membershipQr} alt="Membership QR" empty="Upload your gym's real payment QR" />}
        <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload("/admin/settings/membership-qr", file, "membership"); }} />
      </SectionCard>
      <SectionCard title="Session QR">
        {!ready ? <SkeletonText lines={3} /> : <QrImage src={sessionQr} alt="Session QR" empty="Upload your gym's real payment QR" />}
        <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload("/admin/settings/qr", file, "session"); }} />
      </SectionCard>
      </div>
      </div>
    </div>
  );
}
