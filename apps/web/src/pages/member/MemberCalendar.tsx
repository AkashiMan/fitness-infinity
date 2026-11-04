import { useEffect, useMemo, useState } from "react";
import { addDays, eachDayOfInterval, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from "date-fns";
import { api, php } from "../../lib/api";
import { fmt, TZ } from "../../lib/time";
import { formatInTimeZone } from "date-fns-tz";

export function MemberCalendar() {
  const [view, setView] = useState<"day" | "week" | "month">("week");
  const [cursor, setCursor] = useState(new Date());
  const [trainers, setTrainers] = useState<any[]>([]);
  const [trainerId, setTrainerId] = useState("");
  const [slots, setSlots] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [fee, setFee] = useState(500);

  useEffect(() => {
    api<any[]>("/member/trainers").then((t) => {
      setTrainers(t);
      if (t[0]) setTrainerId(t[0].id);
    });
    api<any>("/member/overview").then((o) => setFee(Number(o.sessionFeePhp)));
  }, []);

  const range = useMemo(() => {
    if (view === "day") return { from: cursor, to: addDays(cursor, 1) };
    if (view === "week") {
      const from = startOfWeek(cursor, { weekStartsOn: 1 });
      return { from, to: addDays(from, 7) };
    }
    const from = startOfMonth(cursor);
    return { from, to: addDays(endOfMonth(cursor), 1) };
  }, [view, cursor]);

  useEffect(() => {
    if (!trainerId) return;
    api<any[]>(`/member/slots?trainerId=${trainerId}&from=${range.from.toISOString()}&to=${range.to.toISOString()}`)
      .then(setSlots)
      .catch((e) => setErr(e.message));
  }, [trainerId, range]);

  const monthDays = eachDayOfInterval({
    start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }),
  });

  return (
    <div className="grid">
      <div className="spread">
        <h1>Training calendar</h1>
        <div className="row">
          <button className="btn secondary" onClick={() => setCursor(addDays(cursor, view === "month" ? -30 : view === "week" ? -7 : -1))}>Prev</button>
          <button className="btn secondary" onClick={() => setCursor(new Date())}>Today</button>
          <button className="btn secondary" onClick={() => setCursor(addDays(cursor, view === "month" ? 30 : view === "week" ? 7 : 1))}>Next</button>
        </div>
      </div>
      <p className="muted">Times are Asia/Manila. Session fee {php(fee)}. A slot is held for 15 minutes until you submit a transfer reference.</p>
      {err ? <div className="flash">{err}</div> : null}
      {msg ? <div className="okmsg">{msg}</div> : null}
      <div className="row">
        <select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
          {trainers.map((t) => <option key={t.id} value={t.id}>{t.profile.fullName || t.profile.email}</option>)}
        </select>
        {(["day", "week", "month"] as const).map((v) => (
          <button key={v} className={view === v ? "btn" : "btn secondary"} onClick={() => setView(v)}>{v}</button>
        ))}
      </div>
      {view === "month" ? (
        <div className="cal">
          <div className="cal-head">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((d) => <div key={d} className="muted">{d}</div>)}</div>
          <div className="cal-grid">
            {monthDays.map((d) => {
              const key = formatInTimeZone(d, TZ, "yyyy-MM-dd");
              const count = slots.filter((s) => formatInTimeZone(s.startsAt, TZ, "yyyy-MM-dd") === key).length;
              return (
                <button key={key} className="day" onClick={() => { setCursor(d); setView("day"); }}>
                  <div>{format(d, "d")}</div>
                  <div className="muted">{count} slots</div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid">
          {slots.length === 0 ? <p className="muted">No open slots in this {view}.</p> : slots.map((s) => (
            <div className="slot" key={s.startsAt}>
              <div>{fmt(s.startsAt)} – {fmt(s.endsAt, "h:mm a")}</div>
              <button className="btn" onClick={async () => {
                setErr(""); setMsg("");
                try {
                  await api("/member/appointments", { method: "POST", body: JSON.stringify({ trainerId, startsAt: s.startsAt }) });
                  setMsg("Reserved for 15 minutes. Open Bookings to submit your transfer reference.");
                  const next = await api<any[]>(`/member/slots?trainerId=${trainerId}&from=${range.from.toISOString()}&to=${range.to.toISOString()}`);
                  setSlots(next);
                } catch (e) {
                  setErr(e instanceof Error ? e.message : "Booking failed");
                }
              }}>Book</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
