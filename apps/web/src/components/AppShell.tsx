import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { api, prefetch } from "../lib/api";
import { applyColorScheme } from "../lib/scheme";
import { Me } from "../App";
import { MenuToggleIcon, useConfirm } from "./ui";

const prefetchPaths = {
  member: ["/member/overview", "/member/plans", "/member/memberships", "/member/appointments", "/member/trainers", "/member/food"],
  trainer: ["/trainer/overview", "/trainer/appointments", "/trainer/weekly-hours", "/trainer/blocks", "/trainer/members"],
  admin: ["/admin/dashboard", "/admin/members", "/admin/plans", "/admin/trainers", "/admin/appointments", "/admin/memberships", "/admin/payments", "/admin/announcements", "/admin/reports", "/admin/settings"],
} as const;

const nav = {
  admin: [
    ["Dashboard", "/admin"],
    ["Members", "/admin/members"],
    ["Trainers", "/admin/trainers"],
    ["Appointments", "/admin/appointments"],
    ["Packages", "/admin/packages"],
    ["Payments", "/admin/payments"],
    ["Settings", "/admin/settings"],
    ["Announcements", "/admin/announcements"],
    ["Reports", "/admin/reports"],
    ["Theme", "/admin/theme"],
    ["Profile", "/admin/profile"],
  ],
  member: [
    ["Home", "/member"],
    ["Packages", "/member/packages"],
    ["Calendar", "/member/calendar"],
    ["Bookings", "/member/bookings"],
    ["Food", "/member/food"],
    ["Profile", "/member/profile"],
  ],
  trainer: [
    ["Home", "/trainer"],
    ["Availability", "/trainer/availability"],
    ["Appointments", "/trainer/appointments"],
    ["Members", "/trainer/members"],
    ["Profile", "/trainer/profile"],
  ],
} as const;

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
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(me.darkMode);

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
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    prefetch([...prefetchPaths[area]]);
  }, [area]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={`shell ${area}${dark ? " dark" : ""}`}>
      <header className="topbar">
        <button className="icon-btn" type="button" aria-label="Menu" onClick={() => setOpen((value) => !value)}>
          <MenuToggleIcon open={open} />
        </button>
        <strong>Fitness Infinity</strong>
      </header>
      {open ? <button className="backdrop" type="button" aria-label="Close menu" onClick={() => setOpen(false)} /> : null}
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">FI</div>
          <div>
            <strong>Fitness Infinity</strong>
            <div className="muted" style={{ fontSize: 12, textTransform: "capitalize" }}>{area}</div>
          </div>
        </div>
        <nav className="nav">
          {nav[area].map(([label, to]) => (
            <NavLink key={to} to={to} end={to.split("/").length <= 2}>
              {label}
            </NavLink>
          ))}
        </nav>
        <div style={{ marginTop: "auto" }}>
          <div className="scheme-toggle" role="group" aria-label="Color scheme">
            <button type="button" className={dark ? "" : "on"} onClick={() => chooseScheme(false)}>Light</button>
            <button type="button" className={dark ? "on" : ""} onClick={() => chooseScheme(true)}>Dark</button>
          </div>
          <div className="muted" style={{ fontSize: 13, padding: "8px 12px" }}>{me.fullName || me.email}</div>
          <button
            className="btn secondary"
            style={{ width: "100%" }}
            onClick={() => {
              confirmAction({
                title: "Log out",
                message: "Are you sure you want to log out?",
                confirmLabel: "Log out",
                tone: "danger",
                success: "Signed out",
                run: async () => {
                  await supabase.auth.signOut();
                  onSignOut();
                },
              });
            }}
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="main animate-fade-up">
        <Outlet context={me} />
      </main>
    </div>
  );
}
