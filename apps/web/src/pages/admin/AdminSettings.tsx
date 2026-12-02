import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import type { Me } from "../../App";
import { api, ApiError } from "../../lib/api";
import { fmt } from "../../lib/time";
import { roleName } from "../../lib/roles";
import { PageHeader, SectionCard, StatusChip, useConfirm } from "../../components/ui";

type ManagedAccount = {
  id: string;
  email: string;
  fullName?: string | null;
  role: string;
  isActive?: boolean;
};

function displayName(row: { fullName?: string | null; email: string }) {
  return row.fullName?.trim() || row.email;
}

export function AdminSettings() {
  const me = useOutletContext<Me>();
  const [gymName, setGymName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [logoAlt, setLogoAlt] = useState("Gym logo");
  const [name, setName] = useState(me.fullName || "");
  const [myPhone, setMyPhone] = useState(me.phone || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [nextEmail, setNextEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [createdAt, setCreatedAt] = useState("");
  const [accounts, setAccounts] = useState<ManagedAccount[]>([]);
  const [accountsReady, setAccountsReady] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const confirmAction = useConfirm();

  function loadAccounts() {
    return api<ManagedAccount[]>("/admin/members")
      .then((rows) => {
        setAccounts(rows);
        setAccountsReady(true);
      })
      .catch((error) => {
        setAccountsReady(true);
        setErr(error instanceof Error ? error.message : "Could not load accounts");
      });
  }

  useEffect(() => {
    api<any>("/admin/site").then((site) => {
      setGymName(site.settings?.gymName || "");
      setAddress(site.settings?.address || "");
      setPhone(site.settings?.phone || "");
      setEmail(site.settings?.email || "");
    }).catch((error) => setErr(error instanceof Error ? error.message : "Could not load gym information"));
    api<any>("/me").then((profile) => setCreatedAt(profile.createdAt || "")).catch(() => undefined);
    loadAccounts();
  }, []);

  const others = accounts.filter((account) => account.id !== me.id);

  return (
    <div className="page-shell">
      <PageHeader title="Settings" description="Gym information, your account, and user management." />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      <SectionCard title="Gym information">
        <div className="field-grid">
          <label className="field"><span>Gym name</span><input value={gymName} onChange={(event) => setGymName(event.target.value)} /></label>
          <label className="field"><span>Address</span><input value={address} onChange={(event) => setAddress(event.target.value)} /></label>
          <label className="field"><span>Contact number</span><input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
          <label className="field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="field"><span>Logo alt text</span><input value={logoAlt} onChange={(event) => setLogoAlt(event.target.value)} /></label>
          <label className="field">
            <span>Gym logo</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              const body = new FormData();
              body.append("file", file);
              body.append("kind", "logo");
              body.append("altText", logoAlt.trim() || "Gym logo");
              api("/admin/site/images", { method: "POST", body })
                .then(() => { setMsg("Logo saved"); setErr(""); })
                .catch((error) => setErr(error instanceof Error ? error.message : "Could not upload the logo"));
            }} />
          </label>
        </div>
        <button className="btn" type="button" onClick={() => {
          api("/admin/site/gym", {
            method: "PATCH",
            body: JSON.stringify({ gymName, address, phone, email }),
          }).then(() => { setMsg("Gym information saved"); setErr(""); })
            .catch((error) => setErr(error instanceof Error ? error.message : "Could not save gym information"));
        }}>Save gym information</button>
      </SectionCard>
      <SectionCard title="Your account">
        <p className="muted">Email {me.email}</p>
        <p className="muted">Role {roleName(me.role)}</p>
        <p className="muted">Created {createdAt ? fmt(createdAt, "MMM d, yyyy") : "—"}</p>
        <div className="field-grid">
          <label className="field"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="field"><span>Phone</span><input value={myPhone} onChange={(event) => setMyPhone(event.target.value)} /></label>
        </div>
        <button className="btn secondary" type="button" onClick={() => {
          api("/me", { method: "PATCH", body: JSON.stringify({ fullName: name, phone: myPhone }) })
            .then(() => { setMsg("Account saved"); setErr(""); })
            .catch((error) => setErr(error instanceof Error ? error.message : "Could not save your account"));
        }}>Save name and phone</button>
        <div className="field-grid">
          <label className="field"><span>Current password</span><input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>
          <label className="field"><span>New password</span><input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></label>
        </div>
        <button className="btn secondary" type="button" onClick={() => {
          api("/me/password", { method: "PATCH", body: JSON.stringify({ currentPassword, newPassword }) })
            .then(() => { setMsg("Password changed"); setCurrentPassword(""); setNewPassword(""); setErr(""); })
            .catch((error) => setErr(error instanceof Error ? error.message : "Could not change the password"));
        }}>Change password</button>
        <div className="field-grid">
          <label className="field"><span>New email</span><input type="email" value={nextEmail} onChange={(event) => setNextEmail(event.target.value)} /></label>
          <label className="field"><span>Current password</span><input type="password" value={emailPassword} onChange={(event) => setEmailPassword(event.target.value)} /></label>
        </div>
        <p className="muted">The new email must be confirmed.</p>
        <button className="btn secondary" type="button" onClick={() => {
          api("/me/email", { method: "PATCH", body: JSON.stringify({ email: nextEmail, currentPassword: emailPassword }) })
            .then(() => { setMsg("The new email must be confirmed."); setErr(""); })
            .catch((error) => setErr(error instanceof Error ? error.message : "Could not change the email"));
        }}>Change email</button>
        {me.role === "super_admin" ? (
          <p><Link className="btn" to="/admin/roles">Manage roles</Link></p>
        ) : (
          <p><button className="btn" type="button" disabled>Manage roles</button></p>
        )}
        {me.role === "super_admin" ? null : <p className="muted">Only the super admin can change roles.</p>}
      </SectionCard>
      <SectionCard title="User Management">
        <p className="muted">Super admin accounts are not listed because they cannot be deactivated.</p>
        {!accountsReady ? <p className="muted">Loading accounts…</p> : others.length === 0 ? (
          <p className="muted">No other accounts.</p>
        ) : (
          <div className="data-scroll">
            <table>
              <thead>
                <tr><th>Name</th><th>Email</th><th>Role</th><th>Account</th><th>Action</th></tr>
              </thead>
              <tbody>
                {others.map((account) => {
                  const next = account.isActive === false;
                  return (
                    <tr key={account.id}>
                      <td>{displayName(account)}</td>
                      <td>{account.email}</td>
                      <td>{roleName(account.role)}</td>
                      <td>{account.isActive === false ? <StatusChip status="Inactive" /> : "Active"}</td>
                      <td>
                        {account.id === me.id ? null : (
                          <button className="btn secondary" type="button" aria-label={`${next ? "Activate" : "Deactivate"} ${displayName(account)}`} onClick={() => {
                            confirmAction({
                              title: next ? "Activate account" : "Deactivate account",
                              message: next
                                ? `Activate ${displayName(account)}?`
                                : `Deactivate ${displayName(account)}? They will be signed out and hidden from booking.`,
                              confirmLabel: next ? "Activate" : "Deactivate",
                              tone: next ? "primary" : "danger",
                              success: next ? "Account activated" : "Account deactivated",
                              run: async () => {
                                try {
                                  await api(`/admin/members/${account.id}/active`, { method: "PATCH", body: JSON.stringify({ active: next }) });
                                  await loadAccounts();
                                } catch (error) {
                                  const extra = error instanceof ApiError && error.appointments.length
                                    ? ` ${error.appointments.map((item) => `${item.memberName} ${fmt(item.startsAt)}`).join(", ")}`
                                    : "";
                                  throw new Error(`${error instanceof Error ? error.message : "Could not change this account"}${extra}`);
                                }
                              },
                            });
                          }}>{next ? "Activate" : "Deactivate"}</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
