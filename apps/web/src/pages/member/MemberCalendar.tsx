import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, php, readCache } from "../../lib/api";
import { fmt, manilaMonthBounds, manilaMonthGrid, shiftMonth } from "../../lib/time";
import { PageHeader, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MemberCalendar() {
  const [overview, setOverview] = useState<any>(() => readCache("/member/overview") ?? null);
  const [trainers, setTrainers] = useState<any[]>(() => readCache<any[]>("/member/trainers") ?? []);
  const [cursor, setCursor] = useState(new Date());
  const [slots, setSlots] = useState<any[]>([]);
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [purpose, setPurpose] = useState("Training session");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [loaded, setLoaded] = useState(false);
  const confirmAction = useConfirm();

  const month = useMemo(() => manilaMonthBounds(cursor), [cursor]);
  const gate = overview?.bookingGate as string | undefined;
  const trainer = overview?.chosenTrainer;

  async function loadOverview() {
    const next = await api<any>("/member/overview");
    setOverview(next);
    return next;
  }

  useEffect(() => {
    loadOverview().catch((e) => setErr(e.message));
    api<any[]>("/member/trainers").then(setTrainers).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (gate !== "active" || !trainer) return;
    setLoaded(false);
    api<any[]>(`/member/slots?from=${month.from.toISOString()}&to=${month.to.toISOString()}`)
      .then((rows) => {
        setSlots(rows);
        setErr("");
        setLoaded(true);
      })
      .catch((e) => {
        setSlots([]);
        setErr(e.message);
        setLoaded(true);
      });
  }, [gate, trainer, month.from, month.to]);

  const openDays = useMemo(() => {
    const keys = new Set<string>();
    for (const slot of slots) keys.add(fmt(slot.startsAt, "yyyy-MM-dd"));
    return keys;
  }, [slots]);

  const times = slots.filter((slot) => fmt(slot.startsAt, "yyyy-MM-dd") === day);

  function chooseTrainer(trainerId: string, name: string) {
    confirmAction({
      title: "Choose trainer",
      message: `Are you sure you want to train with ${name}?`,
      confirmLabel: "Choose trainer",
      tone: "primary",
      success: "Trainer saved",
      run: async () => {
        setErr("");
        try {
          await api("/member/trainer", { method: "PATCH", body: JSON.stringify({ trainerId }) });
          await loadOverview();
        } catch (e) {
          const message = e instanceof Error ? e.message : "Could not save your trainer";
          setErr(message);
          throw new Error(message);
        }
      },
    });
  }

  function book() {
    if (!time) return;
    confirmAction({
      title: "Book session",
      message: "Are you sure you want to book this time?",
      confirmLabel: "Book",
      tone: "primary",
      success: "Session booked",
      run: async () => {
        setErr("");
        setMsg("");
        try {
          await api("/member/appointments", {
            method: "POST",
            body: JSON.stringify({ startsAt: time, purpose }),
          });
          setMsg("Session held for 15 minutes. Open Bookings and send payment proof.");
          setTime(null);
          const rows = await api<any[]>(`/member/slots?from=${month.from.toISOString()}&to=${month.to.toISOString()}`);
          setSlots(rows);
        } catch (e) {
          const message = e instanceof Error ? e.message : "Booking failed";
          setErr(message);
          throw new Error(message);
        }
      },
    });
  }

  return (
    <div className="page-shell">
      <PageHeader
        kicker="Schedule"
        title="Calendar"
        description={overview ? `Times are Asia/Manila. Session fee (per 1-hour booking) ${php(overview.sessionFeePhp)}.` : "Times are Asia/Manila."}
        actions={
          gate === "active" && trainer ? (
            <>
              <button className="btn secondary" onClick={() => { setCursor(shiftMonth(cursor, -1)); setDay(null); setTime(null); }}>Prev</button>
              <button className="btn secondary" onClick={() => { setCursor(new Date()); setDay(null); setTime(null); }}>Today</button>
              <button className="btn secondary" onClick={() => { setCursor(shiftMonth(cursor, 1)); setDay(null); setTime(null); }}>Next</button>
            </>
          ) : null
        }
      />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      {!overview ? (
        <SectionCard title="Calendar"><SkeletonText lines={6} /></SectionCard>
      ) : gate !== "active" ? (
        <SectionCard title={gate === "pending" ? "Waiting for admin review" : "Choose a membership"}>
          {gate === "pending" ? (
            <p>Your package payment is waiting for admin review. Booking stays closed until it is approved.</p>
          ) : (
            <>
              <p>An admin must approve your package before booking opens.</p>
              <Link className="btn" to="/member/packages">Choose a membership</Link>
            </>
          )}
        </SectionCard>
      ) : !trainer ? (
        <SectionCard title="Choose your trainer">
          <p className="muted">You book with one trainer. You can change this later from your profile.</p>
          <div className="list-stack">
            {trainers.map((row) => (
              <button className="list-row" key={row.id} onClick={() => chooseTrainer(row.id, row.profile.fullName || row.profile.email)} style={{ width: "100%", textAlign: "left" }}>
                <strong>{row.profile.fullName || row.profile.email}</strong>
                <div className="muted">{row.specialization}</div>
              </button>
            ))}
          </div>
        </SectionCard>
      ) : (
        <>
          <SectionCard title={month.label}>
            <p className="muted">{trainer.name} · {openDays.size} open {openDays.size === 1 ? "day" : "days"}</p>
            {loaded && slots.length === 0 && !err ? <p>Your trainer has not set hours yet.</p> : null}
            {!loaded ? <SkeletonText lines={6} /> : (
            <div className="cal">
              <div className="cal-head">{WEEK.map((name) => <div key={name} className="muted">{name}</div>)}</div>
              <div className="cal-grid">
                {manilaMonthGrid(month.y, month.m).map((cell) => cell.day == null ? (
                  <div key={cell.key} />
                ) : (
                  <button
                    key={cell.key}
                    className={`day${openDays.has(cell.key) ? " open" : ""}${day === cell.key ? " on" : ""}`}
                    disabled={!openDays.has(cell.key)}
                    onClick={() => { setDay(cell.key); setTime(null); }}
                  >
                    {cell.day}
                  </button>
                ))}
              </div>
            </div>
            )}
          </SectionCard>
          {day ? (
            <SectionCard title={fmt(`${day}T00:00:00.000Z`, "MMMM d")}>
              <div className="time-grid">
                {times.map((slot) => (
                  <button
                    key={slot.startsAt}
                    className={time === slot.startsAt ? "btn" : "btn secondary"}
                    onClick={() => setTime(slot.startsAt)}
                  >
                    {fmt(slot.startsAt, "h:mm a")}
                  </button>
                ))}
              </div>
              {time ? (
                <div style={{ marginTop: 16 }}>
                  <div className="field-grid">
                  <label className="field"><span>Purpose</span><input value={purpose} onChange={(e) => setPurpose(e.target.value)} /></label>
                  </div>
                  <button className="btn" onClick={book}>Book this time</button>
                </div>
              ) : null}
            </SectionCard>
          ) : null}
        </>
      )}
    </div>
  );
}
