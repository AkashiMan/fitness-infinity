import { useEffect, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import type { Me } from "../App";
import { hasContact, siteNav, usePublicSite, type PublicSettings } from "../lib/publicSite";
import { workspacePath } from "../lib/roles";

export function SiteChrome({
  me,
  settings,
  children,
}: {
  me: Me | null;
  settings?: PublicSettings | null;
  children: ReactNode;
}) {
  const fetched = usePublicSite(true);
  const contact = settings === undefined ? fetched.site?.settings : settings;
  const logo = (settings === undefined ? fetched.site?.images : fetched.site?.images)?.find((image) => image.kind === "logo");
  const gymName = contact?.gymName || "Fitness Infinity";
  const [open, setOpen] = useState(false);
  const year = new Date().getFullYear();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="site">
      <a className="skip-link" href="#content">Skip to content</a>
      <header className="site-nav">
        <NavLink className="site-brand" to="/" end onClick={() => setOpen(false)}>{logo ? <img src={logo.url} alt="" width={28} height={28} /> : null}{gymName}</NavLink>
        <div className="site-nav-row">
          <nav className="site-links" aria-label="Website">
            {siteNav.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => isActive ? "on" : undefined} onClick={() => setOpen(false)}>{link.label}</NavLink>
            ))}
          </nav>
          <div className="site-nav-actions">
            {me ? <NavLink className="btn" to={workspacePath(me.role)}>Dashboard</NavLink> : (
              <>
                <NavLink className="btn secondary" to="/login">Login</NavLink>
                <NavLink className="btn" to="/register">Join now</NavLink>
              </>
            )}
          </div>
          <button
            className="icon-btn site-menu"
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => setOpen((value) => !value)}
          >
            <span className="site-menu-bars" aria-hidden="true" />
          </button>
        </div>
      </header>
      {open ? <button className="site-backdrop" type="button" aria-label="Close menu" onClick={() => setOpen(false)} /> : null}
      {open ? (
        <nav id="site-menu" className="site-drawer" aria-label="Website">
          {siteNav.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => isActive ? "on" : undefined} onClick={() => setOpen(false)}>{link.label}</NavLink>
          ))}
          <div className="site-drawer-actions">
            {me ? <NavLink className="btn" to={workspacePath(me.role)} onClick={() => setOpen(false)}>Dashboard</NavLink> : (
              <>
                <NavLink className="btn secondary" to="/login" onClick={() => setOpen(false)}>Login</NavLink>
                <NavLink className="btn" to="/register" onClick={() => setOpen(false)}>Join now</NavLink>
              </>
            )}
          </div>
        </nav>
      ) : null}
      <main id="content">{children}</main>
      <footer className="site-footer">
        <div className="site-footer-grid">
          <div>
            <strong>{gymName}</strong>
            <p className="site-footer-blurb">A gym for memberships, training sessions, and everyday workouts.</p>
          </div>
          <nav aria-label="Quick links">
            <p>Quick links</p>
            {siteNav.map((link) => (
              <NavLink key={link.to} to={link.to} end={link.end}>{link.label}</NavLink>
            ))}
          </nav>
          <nav aria-label="Membership">
            <p>Membership</p>
            <NavLink to="/membership">Membership plans</NavLink>
            <NavLink to="/register">Register</NavLink>
            {me ? <NavLink to={workspacePath(me.role)}>Dashboard</NavLink> : <NavLink to="/login">Login</NavLink>}
          </nav>
          <div>
            <p>Contact</p>
            {hasContact(contact) && contact ? <ContactLines settings={contact} /> : <span className="muted">Details are added by the gym.</span>}
          </div>
        </div>
        <div className="site-footer-base">
          <span>© {year} {gymName}</span>
          <nav aria-label="Legal">
            <NavLink to="/privacy">Privacy</NavLink>
            <NavLink to="/terms">Terms</NavLink>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function ContactLines({ settings }: { settings: PublicSettings }) {
  return (
    <>
      {settings.address ? <span>{settings.address}</span> : null}
      {settings.phone ? <a href={`tel:${settings.phone}`}>{settings.phone}</a> : null}
      {settings.email ? <a href={`mailto:${settings.email}`}>{settings.email}</a> : null}
      {settings.openingHours ? <span>{settings.openingHours}</span> : null}
      {settings.facebookUrl ? <a href={settings.facebookUrl} rel="noopener noreferrer" target="_blank">Facebook</a> : null}
      {settings.instagramUrl ? <a href={settings.instagramUrl} rel="noopener noreferrer" target="_blank">Instagram</a> : null}
      {settings.mapUrl ? <a href={settings.mapUrl} rel="noopener noreferrer" target="_blank">Map</a> : null}
    </>
  );
}
