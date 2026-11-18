import { useEffect, useState } from "react";
import { api, ApiError } from "../../lib/api";
import { roleName } from "../../lib/roles";
import { fmt } from "../../lib/time";
import { EmptyState, Modal, PageHeader, SectionCard, SkeletonTable, useToast } from "../../components/ui";
import type { Me } from "../../App";

const CHOICES = [
  { id: "member", text: "Books sessions, keeps a membership, and uses the diet log." },
  { id: "trainer", text: "Sets availability, runs appointments, and can upload certificates." },
  { id: "admin", text: "Runs the gym. An admin cannot change anyone's role." },
] as const;

type Person = { id: string; email: string; fullName: string | null; role: string };
type Change = { id: string; oldRole: string; newRole: string; createdAt: string; userName: string; changedByName: string };
type AppointmentNote = { memberName: string; startsAt: string };

function displayName(row: { fullName?: string | null; email: string }) {
  return row.fullName?.trim() || row.email;
}

export function AdminRoles({ me }: { me: Me }) {
  const notify = useToast();
  const [people, setPeople] = useState<Person[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [person, setPerson] = useState<Person | null>(null);
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState<AppointmentNote[]>([]);
  const [formErr, setFormErr] = useState("");
  const [password, setPassword] = useState("");

  async function load() {
    const data = await api<{ people: Person[]; changes: Change[] }>("/admin/roles");
    setPeople(data.people);
    setChanges(data.changes);
    setReady(true);
  }

  useEffect(() => {
    load().catch((error) => {
      setErr(error instanceof Error ? error.message : "Could not load roles.");
      setReady(true);
    });
  }, []);

  const needle = query.trim().toLowerCase();
  const visible = people.filter((row) => {
    if (role && row.role !== role) return false;
    if (!needle) return true;
    return displayName(row).toLowerCase().includes(needle) || row.email.toLowerCase().includes(needle);
  });

  function open(row: Person) {
    setPerson(row);
    setNext("");
    setBlocked([]);
    setFormErr("");
    setPassword("");
  }

  async function save() {
    if (!person || !next || next === person.role || !password.trim()) return;
    setBusy(true);
    setBlocked([]);
    setFormErr("");
    try {
      await api(`/admin/users/${person.id}/role`, { method: "PATCH", body: JSON.stringify({ role: next, password }) });
      setPerson(null);
      setPassword("");
      notify("Role updated");
      await load();
    } catch (error) {
      const appointments = error instanceof ApiError ? error.appointments : [];
      if (appointments.length) setBlocked(appointments);
      setFormErr(error instanceof Error ? error.message : "The role could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-shell page-fill">
      <PageHeader title="Roles" description="Change who can sign in as a member, trainer, or admin. Records stay when a role changes." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="People">
        {!ready ? <SkeletonTable rows={6} cols={4} /> : people.length === 0 ? (
          <EmptyState title="No accounts yet" description="People appear here after they register." />
        ) : (
          <>
            <div className="filters">
              <label className="field">
                <span>Search</span>
                <input type="search" value={query} placeholder="Name or email" onChange={(event) => setQuery(event.target.value)} />
              </label>
              <label className="field">
                <span>Role</span>
                <select value={role} onChange={(event) => setRole(event.target.value)}>
                  <option value="">All</option>
                  {["member", "trainer", "admin", "super_admin"].map((item) => <option key={item} value={item}>{roleName(item)}</option>)}
                </select>
              </label>
            </div>
            {visible.length === 0 ? (
              <EmptyState title="No matching accounts" description="Try another name, email, or role." />
            ) : (
              <div className="data-scroll">
                <table>
                  <thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead>
                  <tbody>
                    {visible.map((row) => {
                      const locked = row.id === me.id || row.role === "super_admin";
                      return (
                        <tr key={row.id}>
                          <td>{displayName(row)}</td>
                          <td>{row.email}</td>
                          <td><span className={`role-pill role-${row.role} role-readonly`}>{roleName(row.role)}</span></td>
                          <td>
                            {locked ? <span className="muted">{row.id === me.id ? "This is you" : "Can't change"}</span> : (
                              <button className="btn secondary" type="button" onClick={() => open(row)}>Change role</button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </SectionCard>
      <SectionCard title="Recent changes">
        {!ready ? <SkeletonTable rows={3} cols={2} /> : changes.length === 0 ? (
          <EmptyState title="No role changes yet" description="Changes you make show up here." />
        ) : (
          <div className="list-stack">
            {changes.map((row) => (
              <div className="list-row" key={row.id}>
                <div>
                  <strong>{row.userName}</strong>
                  <div className="muted">{roleName(row.oldRole)} to {roleName(row.newRole)} · by {row.changedByName}</div>
                </div>
                <span className="muted">{fmt(row.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
      <Modal
        open={Boolean(person)}
        title="Change role"
        dirty={Boolean(next) || password.trim().length > 0}
        onClose={() => { if (!busy) setPerson(null); }}
        footer={(close) => (
          <>
            <button className="btn quiet" type="button" onClick={close} disabled={busy}>Cancel</button>
            <button className="btn" type="button" onClick={save} disabled={busy || !next || next === person?.role || !password.trim()}>
              {busy ? "Saving…" : "Change role"}
            </button>
          </>
        )}
      >
        {person ? (
          <div className="stack">
            <p>{displayName(person)} is a {roleName(person.role).toLowerCase()}. Their bookings, payments, and other records stay.</p>
            <div className="stack">
              {CHOICES.map((choice) => (
                <label className="role-choice" key={choice.id}>
                  <input type="radio" name="next-role" value={choice.id} checked={next === choice.id} onChange={() => setNext(choice.id)} />
                  <span>
                    <strong>{roleName(choice.id)}</strong>
                    <span className="note">{choice.text}</span>
                  </span>
                </label>
              ))}
            </div>
            <label className="field">
              <span>Your password</span>
              <input type="password" autoComplete="current-password" value={password} placeholder="Enter your password" onChange={(event) => setPassword(event.target.value)} />
            </label>
            {formErr ? <div className="flash">{formErr}</div> : null}
            {blocked.length ? (
              <div>
                <p>Upcoming appointments:</p>
                <ul className="plain-list">
                  {blocked.map((item) => <li key={`${item.memberName}-${item.startsAt}`}>{item.memberName} · {fmt(item.startsAt)}</li>)}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
