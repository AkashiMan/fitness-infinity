import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { PageHeader } from "../../components/ui";
import { MemberBookings } from "./MemberBookings";
import { MemberCalendar } from "./MemberCalendar";

const TABS = ["book", "bookings"] as const;
type Tab = (typeof TABS)[number];

export function MemberBook() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("tab");
  const tab: Tab = requested === "bookings" ? "bookings" : "book";
  const [actionCount, setActionCount] = useState(0);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const tabs = useRef<Record<Tab, HTMLButtonElement | null>>({ book: null, bookings: null });

  useEffect(() => {
    document.title = "Book a Trainer · Fitness Infinity";
    return () => {
      document.title = "Fitness Infinity";
    };
  }, []);

  const onRows = useCallback((rows: { status: string }[]) => {
    setActionCount(rows.filter((row) => row.status === "awaiting_payment").length);
  }, []);

  function selectTab(next: Tab) {
    const copy = new URLSearchParams(params);
    copy.set("tab", next);
    setParams(copy);
  }

  function onTabsKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = TABS.indexOf(tab);
    const next = TABS[(index + (event.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length];
    selectTab(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="page-shell">
      <PageHeader title="Book a Trainer" description="Choose a trainer, a date, and the hours you want inside their working hours, then pay to confirm." />
      <div className="book-tabs" role="tablist" aria-label="Book a trainer" onKeyDown={onTabsKey}>
        <button
          ref={(node) => { tabs.current.book = node; }}
          id="book-tab-session"
          className="book-tab"
          type="button"
          role="tab"
          aria-selected={tab === "book"}
          aria-controls="book-panel-session"
          tabIndex={tab === "book" ? 0 : -1}
          onClick={() => selectTab("book")}
        >
          Book a session
        </button>
        <button
          ref={(node) => { tabs.current.bookings = node; }}
          id="book-tab-bookings"
          className="book-tab"
          type="button"
          role="tab"
          aria-selected={tab === "bookings"}
          aria-controls="book-panel-bookings"
          tabIndex={tab === "bookings" ? 0 : -1}
          onClick={() => selectTab("bookings")}
        >
          My bookings
          {actionCount > 0 ? <span className="book-tab-count">{actionCount}</span> : null}
        </button>
      </div>
      <div id="book-panel-session" role="tabpanel" aria-labelledby="book-tab-session" hidden={tab !== "book"}>
        <MemberCalendar
          embedded
          onBooked={(id) => {
            setFocusId(id);
            setRevision((value) => value + 1);
            selectTab("bookings");
          }}
        />
      </div>
      <div id="book-panel-bookings" role="tabpanel" aria-labelledby="book-tab-bookings" hidden={tab !== "bookings"}>
        <MemberBookings embedded onOpenBook={() => selectTab("book")} onRows={onRows} focusId={focusId} revision={revision} />
      </div>
    </div>
  );
}
