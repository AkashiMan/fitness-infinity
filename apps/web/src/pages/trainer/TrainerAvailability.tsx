import { useEffect, useMemo, useRef, useState } from "react";
import { api, readCache } from "../../lib/api";
import { clockRange, fmt, manilaMonthBounds, manilaMonthGrid, shiftMonth, ymd } from "../../lib/time";
import { PageHeader, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BOOKED = new Set(["awaiting_payment", "verifying", "paid", "approved", "completed", "no_show"]);

type DayRule = { weekday: number; enabled: boolean; startTime: string; endTime: string };

function shortStart(value: string) {
  const [hour, minute] = value.slice(0, 5).split(":");
  const h = String(Number(hour));
  return minute === "00" ? h : `${h}:${minute}`;
}

function blankRules(start: string, end: string): DayRule[] {
  return NAMES.map((_, index) => ({
    weekday: index + 1,
    enabled: index < 5,
    startTime: start,
    endTime: end,
  }));
}

export function TrainerAvailability() {
  const cached = readCache<any>("/trainer/weekly-hours");
  const [shift, setShift] = useState({ start: cached?.shiftStart || "08:00", end: cached?.shiftEnd || "16:00" });
  const [days, setDays] = useState<DayRule[]>(() => blankRules(cached?.shiftStart || "08:00", cached?.shiftEnd || "16:00"));
  const [openDays, setOpenDays] = useState<string[]>(cached?.openDays || []);
  const [cursor, setCursor] = useState(new Date());
  const [slots, setSlots] = useState<any[]>([]);
  const [blocks, setBlocks] = useState<any[]>(() => readCache<any[]>("/trainer/blocks") ?? []);
  const [appointments, setAppointments] = useState<any[]>(() => readCache<any[]>("/trainer/appointments") ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [hoursReady, setHoursReady] = useState(() => readCache("/trainer/weekly-hours") !== undefined);
  const [editDay, setEditDay] = useState(1);
  const editTouched = useRef(false);
  const [monthReady, setMonthReady] = useState(false);
  const confirmAction = useConfirm();
  const month = useMemo(() => manilaMonthBounds(cursor), [cursor]);

  async function loadMonth() {
    const [open, blocked, booked] = await Promise.all([
      api<any[]>(`/trainer/slots?from=${month.from.toISOString()}&to=${month.to.toISOString()}`),
      api<any[]>("/trainer/blocks"),
      api<any[]>("/trainer/appointments"),
    ]);
    setSlots(open);
    setBlocks(blocked);
    setAppointments(booked);
  }

  useEffect(() => {
    api<any>("/trainer/weekly-hours").then((data) => {
      setShift({ start: data.shiftStart, end: data.shiftEnd });
      const base = blankRules(data.shiftStart, data.shiftEnd);
      for (const row of data.days || []) {
        const index = base.findIndex((day) => day.weekday === row.weekday);
        if (index >= 0) base[index] = { weekday: row.weekday, enabled: row.enabled, startTime: row.startTime, endTime: row.endTime };
      }
      setDays(base);
      if (!editTouched.current) setEditDay(base.find((day) => day.enabled)?.weekday ?? 1);
      setOpenDays(data.openDays || []);
      setHoursReady(true);
    }).catch((e) => { setErr(e.message); setHoursReady(true); });
  }, []);

  useEffect(() => {
    setMonthReady(false);
    loadMonth().then(() => setMonthReady(true)).catch((e) => { setErr(e.message); setMonthReady(true); });
  }, [month.from, month.to]);

  const openKeys = useMemo(() => new Set(slots.map((slot) => fmt(slot.startsAt, "yyyy-MM-dd"))), [slots]);
  const blockedKeys = useMemo(() => new Set(blocks.map((row) => fmt(row.startsAt, "yyyy-MM-dd"))), [blocks]);
  const bookedKeys = useMemo(() => new Set(appointments.filter((row) => BOOKED.has(row.status)).map((row) => fmt(row.startsAt, "yyyy-MM-dd"))), [appointments]);
  const todayKey = ymd(new Date());
  const daySlots = slots.filter((slot) => fmt(slot.startsAt, "yyyy-MM-dd") === selected);
  const dayBlocks = blocks.filter((row) => fmt(row.startsAt, "yyyy-MM-dd") === selected);

  function update(weekday: number, patch: Partial<DayRule>) {
    setDays((current) => current.map((day) => day.weekday === weekday ? { ...day, ...patch } : day));
  }

  function pickDay(weekday: number) {
    editTouched.current = true;
    setEditDay(weekday);
  }

  const editing = days.find((day) => day.weekday === editDay) ?? days[0];

  return (
    <div className="page-shell">
      <PageHeader
        kicker="Schedule"
        title="Availability"
        description="Members book whole hours inside these hours."
        actions={
          <>
            <button className="btn secondary" onClick={() => { setCursor(shiftMonth(cursor, -1)); setSelected(null); }}>Prev</button>
            <button className="btn secondary" onClick={() => { setCursor(new Date()); setSelected(null); }}>Today</button>
            <button className="btn secondary" onClick={() => { setCursor(shiftMonth(cursor, 1)); setSelected(null); }}>Next</button>
          </>
        }
      />
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      <SectionCard title="Weekly hours">
        {!hoursReady ? <SkeletonText lines={6} /> : <>
        <p className="muted">Your shift is {shift.start}–{shift.end}. Each day stays inside that shift.</p>
        <div className="cal week-desk">
          <div className="cal-head">{WEEK.map((name) => <div key={name} className="muted">{name}</div>)}</div>
          <div className="cal-grid">
            {days.map((day) => (
              <div key={day.weekday} className={`day week-cell${day.enabled ? "" : " is-off"}`}>
                <label className="week-check">
                  <input
                    type="checkbox"
                    checked={day.enabled}
                    aria-label={`${NAMES[day.weekday - 1]} working`}
                    onChange={(e) => update(day.weekday, { enabled: e.target.checked })}
                  />
                </label>
                <label className="field"><span>Start</span><input type="time" value={day.startTime} onChange={(e) => update(day.weekday, { startTime: e.target.value })} /></label>
                <label className="field"><span>End</span><input type="time" value={day.endTime} onChange={(e) => update(day.weekday, { endTime: e.target.value })} /></label>
              </div>
            ))}
          </div>
        </div>
        <div className="cal week-phone">
          <div className="cal-head">{WEEK.map((name) => <div key={name} className="muted">{name}</div>)}</div>
          <div className="cal-grid">
            {days.map((day) => (
              <button
                key={day.weekday}
                type="button"
                className={`day week-pick${editDay === day.weekday ? " on" : ""}${day.enabled ? "" : " is-off"}`}
                aria-pressed={editDay === day.weekday}
                onClick={() => pickDay(day.weekday)}
              >
                <span className="week-abbr">{WEEK[day.weekday - 1]}</span>
                <span className={`week-dot${day.enabled ? " on" : ""}`} />
                {day.enabled ? <span className="week-time">{shortStart(day.startTime)}</span> : null}
              </button>
            ))}
          </div>
          {editing ? (
            <div className="day week-editor">
              <p className="week-dayname">{NAMES[editing.weekday - 1]}</p>
              <label className="week-working">
                <input type="checkbox" checked={editing.enabled} onChange={(e) => update(editing.weekday, { enabled: e.target.checked })} />
                Working
              </label>
              <div className="week-times">
                <label className="field"><span>Start</span><input type="time" value={editing.startTime} onChange={(e) => update(editing.weekday, { startTime: e.target.value })} /></label>
                <label className="field"><span>End</span><input type="time" value={editing.endTime} onChange={(e) => update(editing.weekday, { endTime: e.target.value })} /></label>
              </div>
            </div>
          ) : null}
        </div>
        <button
          className="btn"
          onClick={() => confirmAction({
            title: "Save schedule",
            message: "Are you sure you want to save these weekly hours?",
            confirmLabel: "Save",
            tone: "primary",
            success: "Weekly hours saved",
            run: async () => {
              setErr("");
              setMsg("");
              try {
                const saved = await api<any>("/trainer/weekly-hours", {
                  method: "POST",
                  body: JSON.stringify({
                    days: days.map((day) => ({ ...day, startTime: day.startTime.slice(0, 5), endTime: day.endTime.slice(0, 5) })),
                  }),
                });
                setOpenDays(saved.openDays || []);
                setMsg("Weekly hours saved");
                await loadMonth();
              } catch (e) {
                const message = e instanceof Error ? e.message : "Could not save weekly hours";
                setErr(message);
                throw new Error(message);
              }
            },
          })}
        >
          Save weekly hours
        </button>
        {openDays.length ? (
          <div style={{ marginTop: 12 }}>
            <strong>Members can book these dates</strong>
            <div className="muted">{openDays.join(", ")}</div>
          </div>
        ) : null}
        </>}
      </SectionCard>
      <SectionCard title={month.label}>
        {!monthReady ? <SkeletonText lines={6} /> : (
        <div className="cal">
          <div className="cal-head">{WEEK.map((name) => <div key={name} className="muted">{name}</div>)}</div>
          <div className="cal-grid">
            {manilaMonthGrid(month.y, month.m).map((cell) => cell.day == null ? <div key={cell.key} /> : (
              <button
                key={cell.key}
                className={`day${openKeys.has(cell.key) ? " open" : ""}${blockedKeys.has(cell.key) && !openKeys.has(cell.key) ? " blocked" : ""}${bookedKeys.has(cell.key) ? " booked" : ""}${cell.key === todayKey ? " today" : ""}${selected === cell.key ? " on" : ""}`}
                aria-pressed={selected === cell.key}
                aria-label={[
                  cell.key,
                  cell.key === todayKey ? "today" : "",
                  openKeys.has(cell.key) ? "available" : "",
                  blockedKeys.has(cell.key) && !openKeys.has(cell.key) ? "blocked" : "",
                  bookedKeys.has(cell.key) ? "has a booking" : "",
                  selected === cell.key ? "selected" : "",
                ].filter(Boolean).join(", ")}
                onClick={() => setSelected(cell.key)}
              >
                {cell.day}
              </button>
            ))}
          </div>
          <ul className="cal-legend">
            <li><i className="swatch open" aria-hidden="true" /> Available</li>
            <li><i className="swatch blocked" aria-hidden="true" /> Blocked</li>
            <li><i className="swatch booked" aria-hidden="true" /> Booked</li>
            <li><i className="swatch today" aria-hidden="true" /> Today</li>
            <li><i className="swatch on" aria-hidden="true" /> Selected</li>
          </ul>
        </div>
        )}
      </SectionCard>
      {selected ? (
        <SectionCard title={fmt(`${selected}T00:00:00.000Z`, "MMMM d")}>
          <div className="row">
            <button className="btn" onClick={() => confirmAction({
              title: "Block this day",
              message: "Are you sure you want to block this day?",
              confirmLabel: "Block day",
              tone: "danger",
              success: "Day blocked",
              run: async () => { await api("/trainer/blocks/day", { method: "POST", body: JSON.stringify({ date: selected }) }); await loadMonth(); },
            })}>Block this day</button>
            <button className="btn secondary" onClick={() => confirmAction({
              title: "Undo day block",
              message: "Are you sure you want to open this day again?",
              confirmLabel: "Undo block",
              tone: "primary",
              success: "Day block removed",
              run: async () => { await api(`/trainer/blocks/day?date=${selected}`, { method: "DELETE" }); await loadMonth(); },
            })}>Undo day block</button>
          </div>
          {daySlots.length === 0 && dayBlocks.length === 0 ? <p className="muted">No open hours this day.</p> : null}
          {daySlots.map((slot) => (
            <div className="hour-row" key={slot.startsAt}>
              <strong>{fmt(slot.startsAt, "h:mm a")}</strong>
              <button className="btn secondary" onClick={() => confirmAction({
                title: "Block hour",
                message: "Are you sure you want to block this hour?",
                confirmLabel: "Block hour",
                tone: "danger",
                success: "Hour blocked",
                run: async () => { await api("/trainer/blocks", { method: "POST", body: JSON.stringify({ startsAt: slot.startsAt }) }); await loadMonth(); },
              })}>Block hour</button>
            </div>
          ))}
          {dayBlocks.map((row) => (
            <div className="hour-row" key={row.id}>
              <span>{fmt(row.startsAt, "h:mm a")} blocked</span>
              <button className="btn secondary" onClick={() => confirmAction({
                title: "Undo hour block",
                message: "Are you sure you want to open this hour again?",
                confirmLabel: "Undo block",
                tone: "primary",
                success: "Hour block removed",
                run: async () => { await api(`/trainer/blocks/${row.id}`, { method: "DELETE" }); await loadMonth(); },
              })}>Undo</button>
            </div>
          ))}
        </SectionCard>
      ) : null}
    </div>
  );
}
