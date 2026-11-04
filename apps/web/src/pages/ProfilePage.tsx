import { useState } from "react";
import { api } from "../lib/api";
import { Me } from "../App";

export function ProfilePage({ me, onUpdated }: { me: Me; onUpdated: (me: Me) => void }) {
  const [fullName, setFullName] = useState(me.fullName || "");
  const [phone, setPhone] = useState(me.phone || "");
  const [address, setAddress] = useState(me.address || "");
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  return (
    <div className="grid">
      <h1>Profile</h1>
      <div className="panel">
        <h3>Account</h3>
        {msg ? <div className="okmsg">{msg}</div> : null}
        {err ? <div className="flash">{err}</div> : null}
        <div className="muted">Email (read-only)</div>
        <p>{me.email}</p>
        <div className="muted">Account type</div>
        <p style={{ textTransform: "capitalize" }}>{me.role}</p>
        <div className="muted">Account ID</div>
        <p>{me.id}</p>
        <label className="field"><span>Name</span><input value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
        <label className="field"><span>Phone</span><input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="field"><span>Address</span><input value={address} onChange={(e) => setAddress(e.target.value)} /></label>
        <button
          className="btn"
          onClick={async () => {
            setErr("");
            try {
              const updated = await api<Me>("/me", {
                method: "PATCH",
                body: JSON.stringify({ fullName, phone, address }),
              });
              onUpdated(updated);
              setMsg("Profile saved");
            } catch (e) {
              setErr(e instanceof Error ? e.message : "Save failed");
            }
          }}
        >
          Save profile
        </button>
      </div>
      <div className="panel">
        <h3>Change password</h3>
        <label className="field"><span>Current password</span><input type="password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label className="field"><span>New password</span><input type="password" value={newPassword} onChange={(e) => setNew(e.target.value)} minLength={8} /></label>
        <button
          className="btn secondary"
          onClick={async () => {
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
              setErr(e instanceof Error ? e.message : "Password change failed");
            }
          }}
        >
          Update password
        </button>
      </div>
    </div>
  );
}
