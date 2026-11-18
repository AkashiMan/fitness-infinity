import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import QRCode from "qrcode";
import type { Me } from "../../App";
import { api } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, PageHeader, SectionCard, SkeletonList } from "../../components/ui";

type Visit = { id: string; checkedInAt: string; membershipStatus: string };

export function MemberAttendance() {
  const me = useOutletContext<Me>();
  const [image, setImage] = useState("");
  const [expiresAt, setExpiresAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [err, setErr] = useState("");
  const [visits, setVisits] = useState<Visit[]>([]);
  const [visitsReady, setVisitsReady] = useState(false);
  const [visitErr, setVisitErr] = useState("");
  const [noMembership, setNoMembership] = useState(false);
  const refreshing = useRef(false);

  async function loadVisits() {
    setVisitsReady(false);
    try {
      const row = await api<{ rows: Visit[] }>("/member/attendance");
      setVisits(row.rows);
      setVisitErr("");
    } catch (error) {
      setVisits([]);
      setVisitErr("Visits could not be loaded.");
    } finally {
      setVisitsReady(true);
    }
  }

  async function loadToken() {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setErr("You are offline. Connect, then try again.");
      return;
    }
    try {
      const row = await api<{ token: string; expiresAt: string }>("/member/attendance/token");
      const url = await QRCode.toDataURL(row.token, {
        width: 560,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
      });
      setImage(url);
      setExpiresAt(new Date(row.expiresAt).getTime());
      setErr("");
    } catch (error) {
      setImage("");
      setErr(error instanceof Error ? error.message : "The QR could not be loaded.");
    }
  }

  useEffect(() => {
    loadToken();
    loadVisits();
    api<{ membership?: { status?: string } | null }>("/member/overview")
      .then((row) => setNoMembership(!row.membership))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!expiresAt || err || refreshing.current) return;
    if (expiresAt - now > 5000) return;
    refreshing.current = true;
    loadToken().finally(() => { refreshing.current = false; });
  }, [now, expiresAt, err]);

  const seconds = expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / 1000)) : 0;
  const turn = Math.min(1, seconds / 60);
  const radius = 28;
  const length = 2 * Math.PI * radius;

  return (
    <div className="page-shell">
      <PageHeader title="My QR" description="Show this at the front desk. It refreshes every minute." />
      <SectionCard title="Check-in code">
        <div className="qr-layout">
          <div className="qr-plate">
            {image ? <img src={image} alt="Your check-in QR" /> : <div className="qr-missing">{err ? "QR unavailable" : "Loading QR…"}</div>}
          </div>
          <div className="qr-meta">
            <svg className="qr-ring" viewBox="0 0 72 72" aria-hidden="true">
              <circle className="qr-ring-track" cx="36" cy="36" r={radius} />
              <circle
                className="qr-ring-value"
                cx="36"
                cy="36"
                r={radius}
                strokeDasharray={length}
                strokeDashoffset={length * (1 - turn)}
              />
            </svg>
            <p className="qr-seconds">{image ? `${seconds}s` : "—"}</p>
            <strong>{me.fullName?.trim() || me.email}</strong>
            <p className="note">Brightness up</p>
            {noMembership ? <p className="note">Ask the front desk about a membership.</p> : null}
            {err ? (
              <div className="stack">
                <p className="flash">{err}</p>
                <button className="btn" type="button" onClick={loadToken}>Try again</button>
              </div>
            ) : null}
          </div>
        </div>
      </SectionCard>
      <SectionCard title="Your recent visits">
        {!visitsReady ? <SkeletonList rows={3} /> : visitErr ? (
          <div className="stack">
            <p className="flash">{visitErr}</p>
            <button className="btn" type="button" onClick={loadVisits}>Try again</button>
          </div>
        ) : visits.length === 0 ? (
          <EmptyState title="No visits yet" description="Check-ins show up here after the front desk scans your QR." />
        ) : (
          <div className="list-stack">
            {visits.map((row) => (
              <div className="list-row" key={row.id}>
                <div>
                  <strong>{fmt(row.checkedInAt, "MMM d, yyyy")}</strong>
                  <div className="muted">{fmt(row.checkedInAt, "h:mm a")}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
