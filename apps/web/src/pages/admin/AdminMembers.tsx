import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { api, ApiError, php, readCache } from "../../lib/api";
import { fmt, sessionStatusLabel } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonTable, StatusChip, useConfirm } from "../../components/ui";
import { roleName } from "../../lib/roles";
import type { Me } from "../../App";

const ROLES = ["member", "trainer", "admin"];

type Certificate = {
  id: string;
  title: string;
  issuer: string;
  issuedOn: string;
  status: "pending" | "verified" | "rejected";
  rejectReason: string | null;
  showOnWebsite: boolean;
};

type Person = {
  id: string;
  email: string;
  fullName?: string | null;
  phone?: string | null;
  address?: string | null;
  goal?: string | null;
  role: string;
  isActive?: boolean;
  createdAt?: string;
  chosenTrainer?: { profile?: { fullName?: string | null } } | null;
  appointments?: { id: string; startsAt: string; status: string; trainer?: { profile?: { fullName?: string | null } } }[];
  memberships?: { plan?: { name?: string; pricePhp?: number | string }; startsAt?: string; endsAt?: string; status?: string; reference?: string | null }[];
  refundRequests?: { id: string; reason: string; amountPhp: number | string; accountDetails?: string; membership?: { status?: string; plan?: { name?: string } } }[];
  trainer?: {
    id: string;
    bio: string | null;
    specialization: string;
    shiftStart: string;
    shiftEnd: string;
    isActive: boolean;
    showOnWebsite: boolean;
    certificates: Certificate[];
    appointments?: { id: string; startsAt: string; status: string; member?: { fullName?: string | null } }[];
  } | null;
};

function displayName(row: { fullName?: string | null }) {
  return row.fullName?.trim() || "—";
}

function packageName(row: Person) {
  return row.memberships?.[0]?.plan?.name || "";
}

function initials(row: { fullName?: string | null; email: string }) {
  const source = row.fullName?.trim() || row.email;
  return source.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

function yearOf(value: string) {
  return value.slice(0, 4);
}

function roleChangeError(error: unknown) {
  const appointments = error instanceof ApiError ? error.appointments : [];
  const message = error instanceof Error ? error.message : "The role could not be changed.";
  if (!appointments.length) return message;
  return `${message} ${appointments.map((item) => `${item.memberName} · ${fmt(item.startsAt)}`).join(", ")}`;
}

export function AdminMembers() {
  const me = useOutletContext<Me>();
  const [rows, setRows] = useState<Person[]>(() => readCache<Person[]>("/admin/members") ?? []);
  const [ready, setReady] = useState(() => readCache("/admin/members") !== undefined);
  const [err, setErr] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [role, setRole] = useState("");
  const [membership, setMembership] = useState("");
  const [account, setAccount] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const confirmAction = useConfirm();

  async function load() {
    setRows(await api<Person[]>("/admin/members"));
    setReady(true);
  }
  useEffect(() => { load().catch((e) => { setErr(e.message); setReady(true); }); }, []);

  const selected = rows.find((row) => row.id === selectedId) || null;

  useEffect(() => {
    if (!selectedId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId]);

  const names = [...new Set(rows.map(displayName))].sort((a, b) => a.localeCompare(b));
  const goals = [...new Set(rows.map((row) => row.goal || "Maintenance"))].sort((a, b) => a.localeCompare(b));
  const packages = [...new Set(rows.map(packageName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const query = email.trim().toLowerCase();
  const visible = rows.filter((row) => {
    if (query && !String(row.email || "").toLowerCase().includes(query)) return false;
    if (name && displayName(row) !== name) return false;
    if (goal && (row.goal || "Maintenance") !== goal) return false;
    if (role && row.role !== role) return false;
    if (membership === "none") return !packageName(row);
    if (membership && packageName(row) !== membership) return false;
    if (account === "inactive" && row.isActive !== false) return false;
    if (account === "active" && row.isActive === false) return false;
    return true;
  });

  return (
    <div className="page-shell page-fill">
      <PageHeader title="Members" description="People at the gym. Click a name to open their details. A super admin changes a role from the Role column." />
      {err ? <div className="flash">{err}</div> : null}
      <SectionCard title="People">
        {!ready ? <SkeletonTable rows={6} cols={6} /> : rows.length === 0 ? (
          <EmptyState title="No accounts yet" description="Members appear here after they register." />
        ) : (
          <>
            <div className="filters">
              <label className="field">
                <span>Email</span>
                <input type="search" value={email} placeholder="Search by email" onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="field">
                <span>Name</span>
                <select value={name} onChange={(e) => setName(e.target.value)}>
                  <option value="">All</option>
                  {names.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Goal</span>
                <select value={goal} onChange={(e) => setGoal(e.target.value)}>
                  <option value="">All</option>
                  {goals.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Role</span>
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="">All</option>
                  {ROLES.map((item) => <option key={item} value={item}>{roleName(item)}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Account</span>
                <select value={account} onChange={(e) => setAccount(e.target.value)}>
                  <option value="">All</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
              <label className="field">
                <span>Membership</span>
                <select value={membership} onChange={(e) => setMembership(e.target.value)}>
                  <option value="">All</option>
                  <option value="none">None</option>
                  {packages.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            </div>
            {visible.length === 0 ? (
              <EmptyState title="No matching accounts" description="Try another email or a different filter." />
            ) : (
              <div className="data-scroll">
              <table className="member-table">
                <colgroup>
                  <col className="col-name" />
                  <col className="col-email" />
                  <col className="col-goal" />
                  <col className="col-role" />
                  <col className="col-plan" />
                  <col className="col-act" />
                </colgroup>
                <thead><tr><th>Name</th><th>Email</th><th>Goal</th><th>Role</th><th>Membership</th><th></th></tr></thead>
                <tbody>
                  {visible.map((r) => {
                    const mem = r.memberships?.[0];
                    const pending = r.trainer?.certificates.filter((item) => item.status === "pending").length || 0;
                    return (
                      <tr
                        key={r.id}
                        className={r.id === selectedId ? "is-selected" : undefined}
                        onClick={() => setSelectedId(r.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedId(r.id);
                          }
                        }}
                        tabIndex={0}
                      >
                        <td>
                          <button className="row-link" type="button" onClick={() => setSelectedId(r.id)}>{displayName(r)}</button>
                          {r.isActive === false ? <StatusChip status="Inactive" /> : null}
                          {pending ? <div className="note">{pending} certificate{pending === 1 ? "" : "s"} to review</div> : null}
                        </td>
                        <td>{r.email}</td>
                        <td>{r.goal || "Maintenance"}</td>
                        <td onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                          {me.role === "super_admin" && r.id !== me.id ? (
                            <span className={`role-pill role-${r.role}`}>
                              <select
                                aria-label={`Role for ${displayName(r)}`}
                                value={r.role}
                                onChange={(event) => {
                                  const next = event.target.value;
                                  if (!ROLES.includes(next) || next === r.role) return;
                                  confirmAction({
                                    title: "Change role",
                                    message: `Change ${displayName(r)} from ${roleName(r.role)} to ${roleName(next)}? Their records stay. Enter your password to continue.`,
                                    confirmLabel: "Change role",
                                    tone: "primary",
                                    password: true,
                                    success: "Role updated",
                                    run: async (_reason, password) => {
                                      try {
                                        await api(`/admin/users/${r.id}/role`, { method: "PATCH", body: JSON.stringify({ role: next, password }) });
                                        await load();
                                      } catch (error) {
                                        throw new Error(roleChangeError(error));
                                      }
                                    },
                                  });
                                }}
                              >
                                {ROLES.map((item) => <option key={item} value={item}>{roleName(item)}</option>)}
                              </select>
                            </span>
                          ) : (
                            <span className={`role-pill role-${r.role} role-readonly`}>{roleName(r.role)}</span>
                          )}
                        </td>
                        <td>
                          {mem ? (() => {
                            const planLine = `${mem.plan?.name || "Plan"} until ${fmt(mem.endsAt || "", "MMM d, yyyy")}`;
                            const planTitle = `${planLine} ${String(mem.status || "").replaceAll("_", " ")}`;
                            return (
                              <span className="member-plan" title={planTitle}>
                                <span className="member-plan-name">{planLine}</span>
                                {mem.status ? <StatusChip status={mem.status} /> : null}
                              </span>
                            );
                          })() : "None"}
                        </td>
                        <td>
                          <div className="row">
                            {(() => {
                              const request = r.refundRequests?.[0];
                              const asked = request && ["active", "pending"].includes(request.membership?.status || "");
                              if (!asked) return null;
                              return (
                                <button className="btn danger" title={request.reason} onClick={(event) => {
                                  event.stopPropagation();
                                  confirmAction({
                                    title: "Refund membership",
                                    message: `${displayName(r)} asked for a refund of ${request.membership?.plan?.name || "this package"} because: ${request.reason}. The package will end and ${php(request.amountPhp)} will be queued. Enter your password to continue.`,
                                    confirmLabel: "Refund",
                                    tone: "danger",
                                    password: true,
                                    success: "Refund queued",
                                    run: async (_reason, password) => {
                                      await api(`/admin/refund-requests/${request.id}/approve`, { method: "POST", body: JSON.stringify({ password }) });
                                      await load();
                                    },
                                  });
                                }}>Refund</button>
                              );
                            })()}
                          </div>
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
      {selected ? (
        <>
          <button className="person-backdrop" type="button" aria-label="Close details" onClick={() => setSelectedId(null)} />
          <aside className="person-drawer" aria-label={`${displayName(selected)} details`}>
            <header className="person-drawer-head">
              <div className="person-hero">
                <div className="person-avatar" aria-hidden="true">{initials(selected)}</div>
                <div>
                  <p className="note">{roleName(selected.role)}</p>
                  <h2>{displayName(selected)}</h2>
                  <p className="note">{selected.email}</p>
                </div>
              </div>
              <button className="icon-btn" type="button" aria-label="Close details" onClick={() => setSelectedId(null)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </header>
            <div className="person-drawer-body">
              <PersonDetails person={selected} confirmAction={confirmAction} reload={load} onError={setErr} />
            </div>
          </aside>
        </>
      ) : null}
    </div>
  );
}

function PersonDetails({
  person,
  confirmAction,
  reload,
  onError,
}: {
  person: Person;
  confirmAction: ReturnType<typeof useConfirm>;
  reload: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const membership = person.memberships?.[0];
  const request = person.refundRequests?.[0];
  const asked = request && ["active", "pending"].includes(request.membership?.status || "");
  const visits = person.appointments || [];
  const trainerName = person.chosenTrainer?.profile?.fullName?.trim();
  const facts = [
    ["Phone", person.phone?.trim() || "None"],
    ["Address", person.address?.trim() || "None"],
    ["Joined", person.createdAt ? fmt(person.createdAt, "MMM d, yyyy") : "—"],
    ["Goal", person.goal || "Maintenance"],
  ];

  return (
    <div className="stack">
      <div className="person-facts">
        {facts.map(([label, value]) => (
          <div className="person-fact" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
        {trainerName ? (
          <div className="person-fact">
            <span>Chosen trainer</span>
            <strong>{trainerName}</strong>
          </div>
        ) : null}
      </div>

      <section className="stack">
        <h3>Membership</h3>
        {membership ? (
          <div className="detail-card">
            <div className="spread">
              <strong>{membership.plan?.name || "Plan"}</strong>
              {membership.status ? <StatusChip status={membership.status} /> : null}
            </div>
            {membership.plan?.pricePhp != null ? <p className="person-price">{php(membership.plan.pricePhp)}</p> : null}
            <p className="note">
              {membership.startsAt ? fmt(membership.startsAt, "MMM d, yyyy") : "Start not set"}
              {" – "}
              {membership.endsAt ? fmt(membership.endsAt, "MMM d, yyyy") : "No end date"}
            </p>
            {membership.reference ? <p className="note">Reference {membership.reference}</p> : null}
          </div>
        ) : (
          <div className="detail-card">
            <strong>No membership yet</strong>
            <p className="note">A package appears here after this person chooses one.</p>
          </div>
        )}
        {asked ? (
          <div className="detail-card">
            <div className="spread">
              <strong>Refund request</strong>
              <span className="chip warn">Pending</span>
            </div>
            <p className="person-price">{php(request.amountPhp)}</p>
            <p>{request.reason}</p>
            {request.accountDetails ? <p className="note">Pay to: {request.accountDetails}</p> : null}
            <button className="btn danger" type="button" onClick={() => confirmAction({
              title: "Refund membership",
              message: `${displayName(person)} asked for a refund of ${request.membership?.plan?.name || "this package"} because: ${request.reason}. The package will end and ${php(request.amountPhp)} will be queued. Enter your password to continue.`,
              confirmLabel: "Refund",
              tone: "danger",
              password: true,
              success: "Refund queued",
              run: async (_reason, password) => {
                await api(`/admin/refund-requests/${request.id}/approve`, { method: "POST", body: JSON.stringify({ password }) });
                await reload();
              },
            })}>Refund</button>
          </div>
        ) : null}
      </section>

      {person.role === "member" ? (
        <section className="stack">
          <h3>Upcoming sessions</h3>
          {visits.length === 0 ? <p className="note">No upcoming sessions.</p> : (
            <div className="stack">
              {visits.map((visit) => (
                <div className="detail-card" key={visit.id}>
                  <div className="spread">
                    <strong>{visit.trainer?.profile?.fullName?.trim() || "Trainer"}</strong>
                    <StatusChip status={sessionStatusLabel(visit.status, visit.startsAt)} />
                  </div>
                  <p className="note">{fmt(visit.startsAt)}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {person.role === "admin" ? (
        <section className="detail-card">
          <strong>Admin</strong>
          <p>This person runs the gym. They can review payments, packages, and the website. They cannot change anyone's role.</p>
        </section>
      ) : null}

      {person.role === "trainer" ? (
        <TrainerDetails person={person} confirmAction={confirmAction} reload={reload} onError={onError} />
      ) : null}
    </div>
  );
}

function TrainerDetails({
  person,
  confirmAction,
  reload,
  onError,
}: {
  person: Person;
  confirmAction: ReturnType<typeof useConfirm>;
  reload: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const trainer = person.trainer;
  if (!trainer) {
    return <p>This trainer profile is not ready yet. It appears after the role change is saved.</p>;
  }
  const certificates = trainer.certificates || [];

  async function openFile(id: string) {
    const file = await api<{ url: string }>(`/admin/certificates/${id}/file`);
    window.open(file.url, "_blank", "noopener");
  }

  return (
    <div className="stack">
      <section className="stack">
        <h3>Trainer</h3>
        <p>{trainer.specialization} · {trainer.shiftStart} to {trainer.shiftEnd}</p>
        <p className="note">{trainer.showOnWebsite && trainer.isActive ? "Shown on the public website." : "Hidden on the public website."}</p>
        {(trainer.appointments || []).length ? (
          <div className="stack">
            {(trainer.appointments || []).map((visit) => (
              <div className="detail-card" key={visit.id}>
                <strong>{visit.member?.fullName?.trim() || "Member"}</strong>
                <p className="note">{fmt(visit.startsAt)} · {sessionStatusLabel(visit.status, visit.startsAt)}</p>
              </div>
            ))}
            <p className="note">The role can change after these sessions are done.</p>
          </div>
        ) : null}
        <label className="field">
          <span>Bio</span>
          <textarea
            rows={3}
            defaultValue={trainer.bio || ""}
            key={trainer.id}
            onBlur={async (event) => {
              try {
                await api(`/admin/trainers/${trainer.id}`, { method: "PATCH", body: JSON.stringify({ bio: event.target.value }) });
              } catch (error) {
                onError(error instanceof Error ? error.message : "The bio could not be saved.");
              }
            }}
          />
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={trainer.isActive}
            onChange={(event) => {
              const next = event.target.checked;
              confirmAction({
                title: next ? "Activate trainer" : "Deactivate trainer",
                message: next
                  ? "Members will be able to book this trainer again."
                  : "Members will not be able to book this trainer.",
                confirmLabel: next ? "Activate" : "Deactivate",
                tone: next ? "primary" : "danger",
                success: next ? "Trainer activated" : "Trainer marked inactive",
                run: async () => {
                  await api(`/admin/trainers/${trainer.id}`, { method: "PATCH", body: JSON.stringify({ isActive: next }) });
                  await reload();
                },
              });
            }}
          />
          <span>{trainer.isActive ? "Active for booking" : "Inactive"}</span>
        </label>
      </section>
      <section className="stack">
        <h3>Certificates</h3>
        <p className="note">Only verify certificates you have checked.</p>
        {certificates.length === 0 ? (
          <p>No certificates yet.</p>
        ) : certificates.map((row) => (
          <article className="cert-card" key={row.id}>
            <div className="spread">
              <div>
                <strong>{row.title}</strong>
                <p className="muted">{row.issuer} · {yearOf(row.issuedOn)}</p>
              </div>
              <span className={`chip ${row.status === "verified" ? "ok" : row.status === "rejected" ? "bad" : "warn"}`}>
                {row.status === "pending" ? "Pending review" : row.status === "verified" ? "Verified" : "Rejected"}
              </span>
            </div>
            {row.status === "rejected" && row.rejectReason ? <p className="note">{row.rejectReason}</p> : null}
            {row.showOnWebsite && !(trainer.showOnWebsite && trainer.isActive) ? <p className="note">This trainer is not shown on the website, so the certificate stays hidden.</p> : null}
            <div className="row">
              <button className="btn secondary" type="button" onClick={() => openFile(row.id).catch((error) => onError(error instanceof Error ? error.message : "This file could not be opened."))}>View file</button>
              {row.status !== "verified" ? (
                <button className="btn" type="button" onClick={() => confirmAction({
                  title: "Verify certificate",
                  message: `Mark “${row.title}” as verified? Only do this after you have checked the file.`,
                  confirmLabel: "Verify",
                  tone: "success",
                  success: "Certificate verified",
                  run: async () => { await api(`/admin/certificates/${row.id}/verify`, { method: "POST" }); await reload(); },
                })}>Verify</button>
              ) : null}
              {row.status !== "rejected" ? (
                <button className="btn danger" type="button" onClick={() => confirmAction({
                  title: "Reject certificate",
                  message: `Tell ${displayName(person)} why “${row.title}” was not accepted.`,
                  confirmLabel: "Reject",
                  tone: "danger",
                  success: "Certificate rejected",
                  reason: true,
                  reasonRequired: true,
                  reasonPlaceholder: "What should they fix?",
                  run: async (reason) => {
                    await api(`/admin/certificates/${row.id}/reject`, { method: "POST", body: JSON.stringify({ reason }) });
                    await reload();
                  },
                })}>Reject</button>
              ) : null}
              <button
                className={row.showOnWebsite ? "btn secondary" : "btn quiet"}
                type="button"
                disabled={row.status !== "verified"}
                onClick={() => confirmAction({
                  title: row.showOnWebsite ? "Hide certificate" : "Show on website",
                  message: row.showOnWebsite
                    ? `Remove “${row.title}” from the public trainers page?`
                    : `Show “${row.title}” on the public trainers page? It still stays hidden if this trainer is not shown on the website.`,
                  confirmLabel: row.showOnWebsite ? "Hide" : "Show",
                  tone: "primary",
                  success: row.showOnWebsite ? "Hidden on the website" : "Shown on the website",
                  run: async () => {
                    await api(`/admin/certificates/${row.id}`, { method: "PATCH", body: JSON.stringify({ showOnWebsite: !row.showOnWebsite }) });
                    await reload();
                  },
                })}
              >{row.showOnWebsite ? "Shown on website" : "Show on website"}</button>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
