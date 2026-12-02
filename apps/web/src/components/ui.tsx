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
  if (["verified", "approved", "completed", "active", "sent", "paid", "confirmed"].includes(value)) return "ok";
  if (["rejected", "expired", "cancelled", "no_show", "denied", "inactive"].includes(value)) return "bad";
  if (["verifying", "awaiting_payment", "queued", "pending", "waiting for approval"].includes(value)) return "warn";
  if (value === "inactive") return "idle";
  return "progress";
}

function lockPageScroll() {
  const count = Number(document.body.dataset.scrollLock || "0") + 1;
  document.body.dataset.scrollLock = String(count);
  document.body.style.overflow = "hidden";
  return () => {
    const next = Number(document.body.dataset.scrollLock || "1") - 1;
    if (next <= 0) {
      delete document.body.dataset.scrollLock;
      document.body.style.overflow = "";
    } else {
      document.body.dataset.scrollLock = String(next);
    }
  };
}

export function Modal({
  open,
  title,
  size = "md",
  dirty = false,
  onClose,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  size?: "sm" | "md" | "lg";
  dirty?: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode | ((requestClose: () => void) => ReactNode);
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (!open) return;
    const node = ref.current;
    if (!node) return;
    const previous = document.activeElement as HTMLElement | null;
    if (!node.open) node.showModal();
    const unlock = lockPageScroll();
    return () => {
      if (node.open) node.close();
      unlock();
      previous?.focus?.();
    };
  }, [open]);

  function requestClose() {
    if (dirty) {
      setAsk(true);
      return;
    }
    onClose();
  }

  if (!open) return null;

  return createPortal(
    <dialog
      ref={ref}
      className={`layer-dialog modal modal-${size}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div className="modal-panel">
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn modal-close" type="button" aria-label="Close" onClick={requestClose}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        <div className="modal-body">{children}</div>
        <footer className="modal-foot">
          {ask ? (
            <div className="modal-discard">
              <span>Discard unsaved changes?</span>
              <button className="btn quiet" type="button" onClick={() => setAsk(false)}>Keep editing</button>
              <button className="btn danger" type="button" onClick={onClose}>Discard</button>
            </div>
          ) : typeof footer === "function" ? footer(requestClose) : footer}
        </footer>
      </div>
    </dialog>,
    document.body,
  );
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
      {actions ? <div className="row page-actions">{actions}</div> : null}
    </header>
  );
}

function TileIcon() {
  return (
    <span className="stat-tile-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M4 16l5-5 3 3 8-8" />
        <path d="M14 6h6v6" />
      </svg>
    </span>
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
      <TileIcon />
      <div className="stat-tile-label">{label}</div>
      <div className="stat-tile-value">{value}</div>
      {hint ? <div className="stat-tile-hint">{hint}</div> : null}
    </>
  );
  if (to) return <Link className="stat-tile" to={to}>{body}</Link>;
  return <div className="stat-tile">{body}</div>;
}

export function SectionCard({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `section-card ${className}` : "section-card"}>
      <div className="section-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function QrImage({ src, alt, empty }: { src?: string | null; alt: string; empty: string }) {
  const [open, setOpen] = useState(false);
  if (!src) return <EmptyState title="No QR uploaded" description={empty} />;
  return (
    <>
      <button type="button" className="qr-button" onClick={() => setOpen(true)} aria-label={`Enlarge ${alt}`}>
        <img className="qr" src={src} alt={alt} />
        <span className="qr-hint">Save image</span>
      </button>
      {open ? createPortal(
        <div className="code-modal-backdrop" onClick={() => setOpen(false)}>
          <button type="button" className="qr-zoom" onClick={() => setOpen(false)} aria-label="Close enlarged QR">
            <img src={src} alt={alt} />
          </button>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="4" y="5" width="16" height="14" rx="2" />
          <path d="M8 9h8M8 13h5" />
        </svg>
      </span>
      <strong>{title}</strong>
      <p className="muted">{description}</p>
      {action}
    </div>
  );
}

export function SkeletonStats({ count = 3 }: { count?: number }) {
  return (
    <div className="stat-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div className="stat-tile" key={index}>
          <div className="skeleton skeleton-line short" />
          <div className="skeleton stat-tile-icon" />
          <div className="skeleton skeleton-value" />
          <div className="skeleton skeleton-line short" />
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
  reasonRequired?: boolean;
  reasonPlaceholder?: string;
  password?: boolean;
  run: (reason: string, password: string) => Promise<void> | void;
};

type ToastNotice = { kind: "ok" | "error"; text: string };

const ConfirmContext = createContext<((options: ConfirmOptions) => void) | null>(null);
const ToastContext = createContext<(text: string, kind?: "ok" | "error") => void>(() => undefined);

export function useConfirm() {
  const confirmAction = useContext(ConfirmContext);
  if (!confirmAction) throw new Error("Confirm dialog is unavailable");
  return confirmAction;
}

export function useToast() {
  return useContext(ToastContext);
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
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const requestRef = useRef<ConfirmOptions | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const busyRef = useRef(false);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!request) return;
    const node = dialogRef.current;
    if (!node) return;
    if (!node.open) node.showModal();
    const unlock = lockPageScroll();
    return () => {
      if (node.open) node.close();
      unlock();
    };
  }, [request]);

  function close() {
    if (busyRef.current) return;
    requestRef.current = null;
    setRequest(null);
    setReason("");
    setPassword("");
  }

  const confirmAction = useCallback((options: ConfirmOptions) => {
    if (requestRef.current) return;
    requestRef.current = options;
    setReason("");
    setPassword("");
    setRequest(options);
  }, []);

  const notify = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    setToast({ kind, text });
  }, []);

  async function submit() {
    if (!request || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await request.run(reason.trim(), password);
      requestRef.current = null;
      setRequest(null);
      setReason("");
      setPassword("");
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
      <ToastContext.Provider value={notify}>
      {children}
      {toast ? createPortal(
        <div className={`toast ${toast.kind === "error" ? "flash" : "okmsg"}`} role="status">{toast.text}</div>,
        document.body,
      ) : null}
      {request ? createPortal(
        <dialog
          ref={dialogRef}
          className="layer-dialog confirm-layer"
          aria-labelledby={titleId}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div className="confirm-dialog" role="document">
            <div className={`confirm-icon ${request.tone}`}>
              <ConfirmIcon tone={request.tone} />
            </div>
            <h2 id={titleId}>{request.title}</h2>
            <p>{request.message}</p>
            {request.reason ? (
              <label className="field">
                <span>Reason</span>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder={request.reasonPlaceholder || (request.reasonRequired ? "Required" : "Optional")}
                />
              </label>
            ) : null}
            {request.password ? (
              <label className="field">
                <span>Your password</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                />
              </label>
            ) : null}
            <div className="confirm-actions">
              <button className="btn quiet" type="button" onClick={close} disabled={busy}>Cancel</button>
              <button className={confirmClass} type="button" onClick={submit} disabled={busy || (request.reasonRequired && !reason.trim()) || (request.password && !password.trim())}>
                {busy ? "Working…" : request.confirmLabel}
              </button>
            </div>
          </div>
        </dialog>,
        document.body,
      ) : null}
      </ToastContext.Provider>
    </ConfirmContext.Provider>
  );
}
