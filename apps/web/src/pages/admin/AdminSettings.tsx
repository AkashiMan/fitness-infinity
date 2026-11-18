import { useEffect, useState } from "react";
import { api, readCache } from "../../lib/api";
import { PageHeader, QrImage, SectionCard, SkeletonText } from "../../components/ui";

export function AdminSettings() {
  const cached = readCache<any>("/admin/settings");
  const [ready, setReady] = useState(cached !== undefined);
  const [membershipQr, setMembershipQr] = useState<string | null>(cached?.membershipQrUrl ?? null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function load() {
    const s = await api<any>("/admin/settings");
    setMembershipQr(s.membershipQrUrl);
    setReady(true);
  }
  useEffect(() => { load().catch(() => setReady(true)); }, []);

  async function upload(file: File) {
    setErr("");
    setMsg("");
    try {
      const body = new FormData();
      body.append("file", file);
      const json = await api<any>("/admin/settings/membership-qr", { method: "POST", body });
      if (!json.membershipQrUrl) {
        setErr("The QR image has no public address. Check the storage bucket.");
        return;
      }
      setMembershipQr(json.membershipQrUrl);
      setMsg("QR uploaded");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not upload the QR image");
    }
  }

  return (
    <div className="page-shell">
      <PageHeader title="Payment settings" description="Membership QR is for packages." />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      <SectionCard title="Membership QR">
        {!ready ? <SkeletonText lines={3} /> : <QrImage src={membershipQr} alt="Membership QR" empty="Upload your gym's real payment QR" />}
        <input type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); }} />
      </SectionCard>
    </div>
  );
}
