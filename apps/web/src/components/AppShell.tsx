import { NavLink, Outlet } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { Me } from "../App";

const nav = {
  admin: [
    ["Dashboard", "/admin"],
    ["Members", "/admin/members"],
    ["Trainers", "/admin/trainers"],
    ["Payments", "/admin/payments"],
    ["Settings", "/admin/settings"],
    ["Announcements", "/admin/announcements"],
    ["Reports", "/admin/reports"],
    ["Theme", "/admin/theme"],
    ["Profile", "/admin/profile"],
  ],
  member: [
    ["Home", "/member"],
    ["Calendar", "/member/calendar"],
    ["Bookings", "/member/bookings"],
    ["Profile", "/member/profile"],
  ],
  trainer: [
    ["Home", "/trainer"],
    ["Availability", "/trainer/availability"],
    ["Appointments", "/trainer/appointments"],
    ["Profile", "/trainer/profile"],
  ],
} as const;

export function AppShell({
  me,
  area,
  onSignOut,
}: {
  me: Me;
  area: keyof typeof nav;
  onSignOut: () => void;
}) {
  return (
    <div className="shell">
      <aside className="sidebar">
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
          <div className="muted" style={{ fontSize: 13, padding: "8px 12px" }}>{me.fullName || me.email}</div>
          <button
            className="btn secondary"
            style={{ width: "100%" }}
            onClick={async () => {
              await supabase.auth.signOut();
              onSignOut();
            }}
          >
            Sign out
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
