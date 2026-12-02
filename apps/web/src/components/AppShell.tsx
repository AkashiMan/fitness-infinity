import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { signOut as endSession } from "../lib/session";
import { api, prefetch } from "../lib/api";
import { applyColorScheme } from "../lib/scheme";
import { Me } from "../App";
import { usePublicSite } from "../lib/publicSite";
import { AnnouncementBell } from "./AnnouncementBell";
import { MenuToggleIcon, useConfirm } from "./ui";

const prefetchPaths = {
  member: ["/member/overview", "/member/announcements", "/member/plans", "/member/memberships", "/member/appointments", "/member/trainers", "/member/food"],
  trainer: ["/trainer/overview", "/trainer/announcements", "/trainer/appointments", "/trainer/weekly-hours", "/trainer/blocks", "/trainer/members", "/trainer/certificates"],
  admin: ["/admin/dashboard", "/admin/members", "/admin/plans", "/admin/memberships", "/admin/payments", "/admin/announcements", "/admin/reports", "/admin/settings", "/admin/site"],
} as const;

const nav = {
  admin: [
    ["Dashboard", "/admin"],
    ["Members", "/admin/members"],
    ["Attendance", "/admin/attendance"],
    ["Packages", "/admin/packages"],
    ["Payments", "/admin/payments"],
    ["Website", "/admin/website"],
    ["Settings", "/admin/settings"],
    ["Announcements", "/admin/announcements"],
    ["Reports", "/admin/reports"],
    ["Profile", "/admin/profile"],
  ],
  member: [
    ["Home", "/member"],
    ["My QR", "/member/attendance"],
    ["Check-in", "/check-in"],
    ["Membership", "/member/packages"],
    ["Book a Trainer", "/member/book"],
    ["Diet Plan", "/member/food"],
    ["Messages", "/member/messages"],
    ["Profile", "/member/profile"],
  ],
  trainer: [
    ["Home", "/trainer"],
    ["Availability", "/trainer/availability"],
    ["Sessions", "/trainer/appointments"],
    ["Members", "/trainer/members"],
    ["Messages", "/trainer/messages"],
    ["Certificates", "/trainer/certificates"],
    ["Profile", "/trainer/profile"],
  ],
} as const;

const roleLabel = { admin: "Workspace admin", trainer: "Trainer", member: "Member", super_admin: "Super admin" };

function NavGlyph({ label }: { label: string }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  if (label === "Dashboard") return <svg {...common}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>;
  if (label === "Members") return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="3" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a3 3 0 0 1 0 5.75" /></svg>;
  if (label === "Attendance") return <svg {...common}><rect x="6" y="4" width="12" height="16" rx="2" /><path d="M9 4.5h6v2H9z" /><path d="m8.5 12 2 2 4-4" /></svg>;
  if (label === "My QR") return <svg {...common}><rect x="4" y="4" width="6" height="6" /><rect x="14" y="4" width="6" height="6" /><rect x="4" y="14" width="6" height="6" /><path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" /></svg>;
  if (label === "Check-in") return <svg {...common}><rect x="6" y="4" width="12" height="16" rx="2" /><path d="M9 4.5h6v2H9z" /><path d="m8.5 12 2 2 4-4" /></svg>;
  if (label === "Trainers") return <svg {...common}><path d="M6 8v8M18 8v8M4 10v4M20 10v4M6 12h12" /></svg>;
  if (label === "Packages") return <svg {...common}><path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" /><path d="M12 7v10" /></svg>;
  if (label === "Payments") return <svg {...common}><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></svg>;
  if (label === "Website") return <svg {...common}><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m21 16-5-4-4 3-2-2-5 4" /></svg>;
  if (label === "Settings") return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></svg>;
  if (label === "Announcements") return <svg {...common}><path d="M4 10v4l10 4V6L4 10Z" /><path d="M14 8.5a4 4 0 0 1 0 7" /><path d="M7 14v4" /></svg>;
  if (label === "Reports") return <svg {...common}><path d="M4 19V9M10 19V5M16 19v-7M22 19H2" /></svg>;
  if (label === "Certificates") return <svg {...common}><circle cx="12" cy="9" r="5" /><path d="M8.5 13.5 7 21l5-2 5 2-1.5-7.5" /></svg>;
  if (label === "Roles") return <svg {...common}><circle cx="8" cy="14" r="4" /><path d="m11 12 9-9" /><path d="m16 7 2 2" /><path d="m18 5 2 2" /></svg>;
  if (label === "Profile") return <svg {...common}><circle cx="12" cy="8" r="3" /><path d="M5 19a7 7 0 0 1 14 0" /></svg>;
  if (label === "Home") return <svg {...common}><path d="m4 11 8-7 8 7" /><path d="M6 10v9h12v-9" /></svg>;
  if (label === "Book a Trainer") return <svg {...common}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /><path d="m9 15 2 2 4-4" /></svg>;
  if (label === "Diet Plan") return <svg {...common}><path d="M6 3v8a3 3 0 0 0 6 0V3M9 3v18M16 4v7a3 3 0 0 0 3 3h0a2 2 0 0 0 2-2V8" /></svg>;
  if (label === "Availability") return <svg {...common}><circle cx="12" cy="12" r="8" /><path d="M12 8v5l3 2" /></svg>;
  if (label === "Sessions") return <svg {...common}><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M9 14l2 2 4-4" /></svg>;
  if (label === "Messages") return <svg {...common}><path d="M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8l-4 3v-3H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z" /></svg>;
  return <svg {...common}><circle cx="12" cy="12" r="3" /></svg>;
}

function DumbbellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 8v8M18 8v8M4 10v4M20 10v4M6 12h12" />
    </svg>
  );
}

export function AppShell({
  me,
  area,
  onUpdated,
  onSignOut,
}: {
  me: Me;
  area: keyof typeof nav;
  onUpdated: (me: Me) => void;
  onSignOut: () => void;
}) {
  const confirmAction = useConfirm();
  const publicSite = usePublicSite();
  const gymName = publicSite.site?.settings.gymName || "Fitness Infinity";
  const logo = publicSite.site?.images.find((image) => image.kind === "logo");
  const location = useLocation();
  const menuButton = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(me.darkMode);
  const links = nav[area];
  const current = [...links].reverse().find(([, to]) => location.pathname === to || (to !== `/${area}` && location.pathname.startsWith(`${to}/`)));
  const crumb = current?.[0] || "Home";
  const initials = (me.fullName || me.email || "FI")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const today = new Date().toLocaleDateString("en-US", {
    timeZone: "Asia/Manila",
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  useEffect(() => {
    setDark(me.darkMode);
  }, [me.darkMode]);

  async function chooseScheme(next: boolean) {
    const previous = dark;
    setDark(next);
    try {
      const updated = await api<Me>("/me", { method: "PATCH", body: JSON.stringify({ darkMode: next }) });
      applyColorScheme(updated.darkMode);
      onUpdated(updated);
    } catch {
      setDark(previous);
    }
  }

  useEffect(() => {
    document.body.dataset.area = area;
    return () => { delete document.body.dataset.area; };
  }, [area]);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const paths: string[] = [...prefetchPaths[area]];
    prefetch(paths);
  }, [area]);

  function signOut() {
    confirmAction({
      title: "Log out",
      message: "Are you sure you want to log out?",
      confirmLabel: "Log out",
      tone: "danger",
      success: "Signed out",
      run: async () => {
        await endSession();
        onSignOut();
      },
    });
  }

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
      menuButton.current?.focus();
    };
  }, [open]);

  return (
    <div className={`shell ${area}${dark ? " dark" : ""}${open ? " menu-open" : ""}`}>
      {open ? <button className="backdrop" type="button" aria-label="Close menu" onClick={() => setOpen(false)} /> : null}
      <aside ref={drawerRef} id="app-drawer" className={`sidebar ${open ? "open" : ""}`} tabIndex={-1} aria-label="Menu">
        <div className="brand">
          {logo ? <img className="avatar" src={logo.url} alt="" /> : <div className="avatar" aria-hidden="true">{me.avatarUrl ? <img src={me.avatarUrl} alt="" /> : initials}</div>}
          <div>
            <strong>{me.fullName || me.email}</strong>
            <div className="muted">{me.role === "super_admin" ? roleLabel.super_admin : roleLabel[area]}</div>
          </div>
        </div>
        {(area === "admin"
          ? [
              { label: "Workspace", items: links.slice(0, 4) },
              { label: "Manage", items: links.slice(4) },
            ]
          : [{ label: "Workspace", items: links }]
        ).map((group) => (
          <div key={group.label}>
            <p className="nav-label">{group.label}</p>
            <nav className="nav">
              {group.items.map(([label, to]) => (
                <NavLink key={to} to={to} end={to.split("/").length <= 2} onClick={() => setOpen(false)}>
                  <NavGlyph label={label} />
                  {label}
                </NavLink>
              ))}
            </nav>
          </div>
        ))}
        <div className="sidebar-foot">
          <div className="status-chip">All systems operational</div>
          <div className="wordmark">{logo ? <img src={logo.url} alt="" width={22} height={22} /> : <DumbbellIcon />} {gymName}</div>
          <button
            type="button"
            className="scheme-switch"
            role="switch"
            aria-checked={dark}
            aria-label="Dark mode"
            onClick={() => chooseScheme(!dark)}
          >
            <span>Dark mode</span>
            <span className="scheme-switch-track" aria-hidden="true"><span className="scheme-switch-thumb" /></span>
          </button>
          <button className="btn secondary" style={{ width: "100%" }} onClick={signOut}>
            Sign out
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button
            ref={menuButton}
            className="icon-btn menu-btn"
            type="button"
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="app-drawer"
            onClick={() => setOpen((value) => !value)}
          >
            <MenuToggleIcon open={open} />
          </button>
          <p className="crumb">{me.role === "super_admin" ? roleLabel.super_admin : roleLabel[area]} <span>›</span> {crumb}</p>
          <div className="topbar-tools">
            {area === "member" || area === "trainer" ? (
              <AnnouncementBell path={area === "member" ? "/member/announcements" : "/trainer/announcements"} />
            ) : null}
            <time className="today">{today}</time>
          </div>
        </header>
        <Outlet context={me} />
      </main>
    </div>
  );
}
