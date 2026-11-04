import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";

export function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function statusTone(status: string) {
  const value = status.toLowerCase();
  if (["verified", "approved", "completed", "active", "sent", "paid"].includes(value)) return "ok";
  if (["rejected", "expired", "cancelled", "no_show", "denied"].includes(value)) return "bad";
  if (["verifying", "awaiting_payment", "queued", "pending"].includes(value)) return "warn";
  return "progress";
}

export function StatusChip({ status }: { status: string }) {
  return <span className={`chip ${statusTone(status)}`}>{status.replaceAll("_", " ")}</span>;
}

export function PageHeader({
  kicker,
  title,
  description,
  actions,
}: {
  kicker?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {kicker ? <p className="page-kicker">{kicker}</p> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </header>
  );
}

export function StatTile({
  label,
  value,
  hint,
  to,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  to?: string;
}) {
  const body = (
    <>
      <div className="stat-tile-value">{value}</div>
      <div>
        <div className="stat-tile-label">{label}</div>
        {hint ? <div className="stat-tile-hint">{hint}</div> : null}
      </div>
    </>
  );
  if (to) return <Link className="stat-tile" to={to}>{body}</Link>;
  return <div className="stat-tile">{body}</div>;
}

export function SectionCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="section-card">
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p className="muted">{description}</p>
    </div>
  );
}

export function SkeletonStats({ count = 3 }: { count?: number }) {
  return (
    <div className="stat-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="stat-tile" key={index}>
          <div className="skeleton skeleton-value" />
          <div>
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonTable({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="skeleton-table" aria-hidden="true">
      {Array.from({ length: rows }, (_, row) => (
        <div className="skeleton-row" key={row}>
          {Array.from({ length: cols }, (_, col) => <div className="skeleton skeleton-line" key={col} />)}
        </div>
      ))}
    </div>
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="list-stack" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div className="list-row" key={index}>
          <div className="session-main">
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line short" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => (
        <div className={`skeleton skeleton-line${index === lines - 1 ? " short" : ""}`} key={index} />
      ))}
    </div>
  );
}

export function MenuToggleIcon({ open }: { open: boolean }) {
  const line = {
    transformBox: "view-box" as const,
    transformOrigin: "center",
    transition: "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out",
  };
  return (
    <svg className="menu-toggle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <line className="menu-toggle-line" x1="4" y1="7" x2="20" y2="7" style={{ ...line, transform: open ? "rotate(45deg) translateY(5px)" : "none" }} />
      <line className="menu-toggle-line" x1="4" y1="12" x2="20" y2="12" style={{ ...line, opacity: open ? 0 : 1, transform: open ? "scaleX(0.3)" : "none" }} />
      <line className="menu-toggle-line" x1="4" y1="17" x2="20" y2="17" style={{ ...line, transform: open ? "rotate(-45deg) translateY(-5px)" : "none" }} />
    </svg>
  );
}

export type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel: string;
  tone: "danger" | "primary" | "success";
  success: string;
  reason?: boolean;
  run: (reason: string) => Promise<void> | void;
};

type ToastNotice = { kind: "ok" | "error"; text: string };

const ConfirmContext = createContext<((options: ConfirmOptions) => void) | null>(null);

export function useConfirm() {
  const confirmAction = useContext(ConfirmContext);
  if (!confirmAction) throw new Error("Confirm dialog is unavailable");
  return confirmAction;
}

function ConfirmIcon({ tone }: { tone: ConfirmOptions["tone"] }) {
  if (tone === "danger") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
        <path d="M10.3 4.8 2.7 18a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 4.8a2 2 0 0 0-3.4 0Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
    </svg>
  );
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmOptions | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const requestRef = useRef<ConfirmOptions | null>(null);
  const titleId = useId();
  const busyRef = useRef(false);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!request) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current) close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [request]);

  function close() {
    if (busyRef.current) return;
    requestRef.current = null;
    setRequest(null);
    setReason("");
  }

  const confirmAction = useCallback((options: ConfirmOptions) => {
    if (requestRef.current) return;
    requestRef.current = options;
    setReason("");
    setRequest(options);
  }, []);

  async function submit() {
    if (!request || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await request.run(reason.trim());
      requestRef.current = null;
      setRequest(null);
      setReason("");
      setToast({ kind: "ok", text: request.success });
    } catch (error) {
      setToast({ kind: "error", text: error instanceof Error ? error.message : "Something went wrong" });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const confirmClass = request?.tone === "danger" ? "btn danger" : request?.tone === "success" ? "btn success" : "btn";

  return (
    <ConfirmContext.Provider value={confirmAction}>
      {children}
      {toast ? createPortal(
        <div className={`toast ${toast.kind === "error" ? "flash" : "okmsg"}`} role="status">{toast.text}</div>,
        document.body,
      ) : null}
      {request ? createPortal(
        <div className="confirm-backdrop" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <div className={`confirm-icon ${request.tone}`}>
              <ConfirmIcon tone={request.tone} />
            </div>
            <h2 id={titleId}>{request.title}</h2>
            <p>{request.message}</p>
            {request.reason ? (
              <label className="field">
                <span>Reason</span>
                <textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Optional" />
              </label>
            ) : null}
            <div className="confirm-actions">
              <button className="btn quiet" type="button" onClick={close} disabled={busy}>Cancel</button>
              <button className={confirmClass} type="button" onClick={submit} disabled={busy}>
                {busy ? "Working…" : request.confirmLabel}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </ConfirmContext.Provider>
  );
}
