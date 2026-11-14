import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { Me } from "../App";
import { PageHeader, QrImage, SectionCard, useConfirm } from "../components/ui";

const GOALS = ["Weight loss", "Muscle gain", "Endurance", "Maintenance"];

export function ProfilePage({ me, onUpdated }: { me: Me; onUpdated: (me: Me) => void }) {
  const [fullName, setFullName] = useState(me.fullName || "");
  const [phone, setPhone] = useState(me.phone || "");
  const [address, setAddress] = useState(me.address || "");
  const [goal, setGoal] = useState(me.goal || "Maintenance");
  const [specialization, setSpecialization] = useState(me.trainer?.specialization || "General Fitness");
  const [shiftStart, setShiftStart] = useState(me.trainer?.shiftStart || "08:00");
  const [shiftEnd, setShiftEnd] = useState(me.trainer?.shiftEnd || "16:00");
  const [bio, setBio] = useState(me.trainer?.bio || "");
  const [qrUrl, setQrUrl] = useState(me.trainer?.qrUrl || null);
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [trainerId, setTrainerId] = useState(me.chosenTrainerId || "");
  const [trainers, setTrainers] = useState<{ id: string; profile: { fullName: string | null; email: string } }[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();
  const showGoal = me.role === "member" || me.role === "trainer";

  useEffect(() => {
    if (me.role !== "member") return;
    api<{ id: string; profile: { fullName: string | null; email: string } }[]>("/member/trainers")
      .then(setTrainers)
      .catch(() => undefined);
  }, [me.role]);

  return (
    <div className="page-shell">
      <PageHeader kicker="Account" title="Profile" description="Your name, contact details, and fitness goal are shared inside the gym workspace." />
      {msg ? <div className="okmsg">{msg}</div> : null}
      {err ? <div className="flash">{err}</div> : null}
      <div className="section-grid two">
      <SectionCard title="Details">
        <div className="meta-row">
          <div>
            <div className="muted">Email</div>
            <p>{me.email}</p>
          </div>
          <div>
            <div className="muted">Account type</div>
            <p style={{ textTransform: "capitalize" }}>{me.role}</p>
          </div>
        </div>
        <div className="field-grid">
        <label className="field"><span>Name</span><input value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
        <label className="field"><span>Phone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="field wide"><span>Address</span><input value={address} onChange={(e) => setAddress(e.target.value)} /></label>
        {showGoal ? (
          <label className="field">
            <span>Fitness goal</span>
            <select value={goal} onChange={(e) => setGoal(e.target.value)}>
              {GOALS.map((item) => <option key={item}>{item}</option>)}
            </select>
          </label>
        ) : null}
        {me.role === "member" ? (
          <label className="field">
            <span>My trainer</span>
            <select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
              <option value="">Choose a trainer</option>
              {trainers.map((trainer) => (
                <option key={trainer.id} value={trainer.id}>{trainer.profile.fullName || trainer.profile.email}</option>
              ))}
            </select>
          </label>
        ) : null}
        {me.trainer ? (
          <>
            <label className="field"><span>Specialization</span><input value={specialization} onChange={(e) => setSpecialization(e.target.value)} /></label>
            <label className="field"><span>Shift start</span><input value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} placeholder="08:00" /></label>
            <label className="field"><span>Shift end</span><input value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} placeholder="16:00" /></label>
            <label className="field wide"><span>Bio</span><textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} /></label>
          </>
        ) : null}
        <button
          className="btn"
          onClick={() => confirmAction({
            title: "Save profile",
            message: "Are you sure you want to save these changes?",
            confirmLabel: "Save",
            tone: "primary",
            success: "Profile saved",
            run: async () => {
              setErr("");
              try {
                await api<Me>("/me", {
                  method: "PATCH",
                  body: JSON.stringify({
                    fullName,
                    phone,
                    address,
                    ...(showGoal ? { goal } : {}),
                    ...(me.trainer ? { specialization, shiftStart, shiftEnd, bio } : {}),
                  }),
                });
                if (me.role === "member" && trainerId) {
                  await api("/member/trainer", { method: "PATCH", body: JSON.stringify({ trainerId }) });
                }
                onUpdated(await api<Me>("/me"));
                setMsg("Profile saved");
              } catch (e) {
                const message = e instanceof Error ? e.message : "Save failed";
                setErr(message);
                throw new Error(message);
              }
            },
          })}
        >
          Save profile
        </button>
        </div>
      </SectionCard>
      <SectionCard title="Password">
        <div className="field-grid one">
        <label className="field"><span>Current password</span><input type="password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label className="field"><span>New password</span><input type="password" value={newPassword} onChange={(e) => setNew(e.target.value)} minLength={8} /></label>
        <button
          className="btn secondary"
          onClick={() => confirmAction({
            title: "Update password",
            message: "Are you sure you want to change your password?",
            confirmLabel: "Update password",
            tone: "primary",
            success: "Password updated",
            run: async () => {
              setErr("");
              try {
                await api("/me/password", {
                  method: "PATCH",
                  body: JSON.stringify({ currentPassword, newPassword }),
                });
                setMsg("Password updated");
                setCurrent("");
                setNew("");
              } catch (e) {
                const message = e instanceof Error ? e.message : "Password change failed";
                setErr(message);
                throw new Error(message);
              }
            },
          })}
        >
          Update password
        </button>
        </div>
      </SectionCard>
      </div>
      {me.trainer ? (
        <SectionCard title="Session QR">
          <p className="muted">Members see this QR when they pay for a session with you. If you leave it empty, they see the gym session QR.</p>
          <QrImage src={qrUrl} alt="Your session QR" empty="Upload your gym's real payment QR" />
          <input type="file" accept="image/*" onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            confirmAction({
              title: "Upload session QR",
              message: "Are you sure you want to replace your session QR?",
              confirmLabel: "Upload",
              tone: "primary",
              success: "Session QR uploaded",
              run: async () => {
                const body = new FormData();
                body.append("file", file);
                try {
                  const saved = await api<{ qrUrl: string | null }>("/trainer/qr", { method: "POST", body });
                  if (!saved.qrUrl) {
                    const message = "The QR image has no public address. Check the storage bucket.";
                    setErr(message);
                    throw new Error(message);
                  }
                  setQrUrl(saved.qrUrl);
                  setMsg("Session QR uploaded");
                } catch (error) {
                  const message = error instanceof Error ? error.message : "Upload failed";
                  setErr(message);
                  throw new Error(message);
                }
              },
            });
          }} />
        </SectionCard>
      ) : null}
    </div>
  );
}
