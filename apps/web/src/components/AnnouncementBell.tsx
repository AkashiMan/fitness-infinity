import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { fmt } from "../lib/time";

type Note = { id: string; title: string; body: string; createdAt: string };

export function AnnouncementBell({ path }: { path: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Note[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const next = await api<Note[]>(path);
        if (!stop) setRows(next);
      } catch {
        if (!stop) setRows([]);
      }
    }
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [path]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const unread = rows.length;

  return (
    <div className="notify" ref={root}>
      <button
        className="notify-btn"
        type="button"
        aria-label={unread ? `Announcements, ${unread} new` : "Announcements"}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 ? <span className="notify-count">{unread > 9 ? "9+" : unread}</span> : null}
      </button>
      {open ? (
        <div className="notify-panel" role="dialog" aria-label="Announcements">
          {rows.length === 0 ? (
            <p className="muted">No announcements yet.</p>
          ) : rows.map((row) => (
            <article className="notify-item" key={row.id}>
              <strong>{row.title}</strong>
              <p>{row.body}</p>
              <div className="muted">{fmt(row.createdAt)}</div>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
