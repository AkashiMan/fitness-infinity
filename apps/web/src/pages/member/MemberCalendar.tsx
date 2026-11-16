import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, php, readCache, referenceError } from "../../lib/api";
import { fmt, manilaMonthBounds, manilaMonthGrid, shiftMonth } from "../../lib/time";
import { PageHeader, QrImage, SectionCard, SkeletonText, useConfirm } from "../../components/ui";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type OpeningTrainer = { id: string; name: string; specialization: string; qrUrl: string | null };
type Opening = { startsAt: string; endsAt: string; trainers: OpeningTrainer[] };

export function MemberCalendar() {
  const [overview, setOverview] = useState<any>(() => readCache("/member/overview") ?? null);
  const [openings, setOpenings] = useState<Opening[]>([]);
  const [cursor, setCursor] = useState(new Date());
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [trainerId, setTrainerId] = useState("");
  const [purpose, setPurpose] = useState("Training session");
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const [waiting, setWaiting] = useState("");
  const [loaded, setLoaded] = useState(false);
  const confirmAction = useConfirm();

  const month = useMemo(() => manilaMonthBounds(cursor), [cursor]);
  const gate = overview?.bookingGate as string | undefined;

  useEffect(() => {
    api<any>("/member/overview").then(setOverview).catch((e) => setErr(e.message));
  }, []);

  useEffect(() => {
    if (gate !== "active") return;
    setLoaded(false);
    api<Opening[]>(`/member/openings?from=${month.from.toISOString()}&to=${month.to.toISOString()}`)
      .then((rows) => {
        setOpenings(rows);
        setErr("");
        setLoaded(true);
      })
      .catch((e) => {
        setOpenings([]);
        setErr(e.message);
        setLoaded(true);
      });
  }, [gate, month.from, month.to]);

  const trainers = useMemo(() => {
    const map = new Map<string, OpeningTrainer>();
    for (const slot of openings) {
      for (const trainer of slot.trainers) map.set(trainer.id, trainer);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [openings]);

  const trainer = trainers.find((row) => row.id === trainerId) || null;
  const trainerOpenings = openings.filter((slot) => slot.trainers.some((row) => row.id === trainerId));

  const openDays = useMemo(() => {
    const keys = new Set<string>();
    for (const slot of trainerOpenings) keys.add(fmt(slot.startsAt, "yyyy-MM-dd"));
    return keys;
  }, [trainerOpenings]);

  const times = trainerOpenings.filter((slot) => fmt(slot.startsAt, "yyyy-MM-dd") === day);
  const windowLabel = times.length
    ? `${fmt(times[0].startsAt, "h:mm a")} – ${fmt(times[times.length - 1].endsAt, "h:mm a")}`
    : "";

  function chooseTrainer(id: string) {
    setTrainerId(id);
    setDay(null);
    setTime("");
    setReference("");
    setProof(null);
  }

  function pickDay(key: string) {
    setDay(key);
    setTime("");
    setReference("");
    setProof(null);
  }

  function shift(next: Date) {
    setCursor(next);
    setDay(null);
    setTime("");
    setReference("");
    setProof(null);
  }

  function pay() {
    if (!time || !trainer) return;
    if (!trainer.qrUrl) {
      setErr("This trainer has not uploaded a payment QR.");
      return;
    }
    if (!proof) {
      setErr("Payment proof is required");
      return;
    }
    const invalid = referenceError(reference);
    if (invalid) {
      setErr(invalid);
      return;
    }
    const when = fmt(time, "MMM d, h:mm a");
    const file = proof;
    const ref = reference.trim();
    confirmAction({
      title: "Send payment",
      message: `Pay ${trainer.name} for ${when}? The session stays pending until that trainer approves it.`,
      confirmLabel: "Send payment",
      tone: "primary",
      success: "Waiting for trainer approval",
      run: async () => {
        setErr("");
        let bookedId = "";
        try {
          await api("/member/trainer", { method: "PATCH", body: JSON.stringify({ trainerId: trainer.id }) });
          const booked = await api<{ id: string }>("/member/appointments", {
            method: "POST",
            body: JSON.stringify({ startsAt: time, purpose }),
          });
          bookedId = booked.id;
          const body = new FormData();
          body.append("reference", ref);
          body.append("file", file);
          await api(`/member/appointments/${booked.id}/reference`, { method: "POST", body });
          setWaiting(`${when} with ${trainer.name} is waiting for that trainer to approve the payment.`);
          setTrainerId("");
          setDay(null);
          setTime("");
          setReference("");
          setProof(null);
          setPurpose("Training session");
          const rows = await api<Opening[]>(`/member/openings?from=${month.from.toISOString()}&to=${month.to.toISOString()}`);
          setOpenings(rows);
        } catch (e) {
          const message = e instanceof Error ? e.message : "Payment failed";
          const held = bookedId ? " The session is held. Finish the proof on Bookings." : "";
          setErr(`${message}${held}`);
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
        description={overview ? `Times are Asia/Manila. Choose a trainer, then a date they are free, then a time inside their hours. Pay with that trainer's QR and wait for their approval. Book at least 2 days ahead. Session fee (per 1-hour booking) ${php(overview.sessionFeePhp)}.` : "Times are Asia/Manila. Choose a trainer, then a date, then a time."}
        actions={
          gate === "active" ? (
            <>
              <button className="btn secondary" onClick={() => shift(shiftMonth(cursor, -1))}>Prev</button>
              <button className="btn secondary" onClick={() => shift(new Date())}>Today</button>
              <button className="btn secondary" onClick={() => shift(shiftMonth(cursor, 1))}>Next</button>
            </>
          ) : null
        }
      />
      {err ? <div className="flash">{err}</div> : null}
      {waiting ? <div className="okmsg">{waiting}</div> : null}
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
      ) : (
        <>
          <SectionCard title="1. Choose a trainer">
            <p className="muted">The dates and times follow this trainer.</p>
            {!loaded ? <SkeletonText lines={2} /> : trainers.length === 0 ? (
              <p>No trainers have open hours this month.</p>
            ) : (
              <label className="field">
                <span>Trainer</span>
                <select value={trainerId} onChange={(e) => chooseTrainer(e.target.value)}>
                  <option value="">Choose a trainer</option>
                  {trainers.map((row) => (
                    <option key={row.id} value={row.id}>{row.name} · {row.specialization}</option>
                  ))}
                </select>
              </label>
            )}
          </SectionCard>
          {trainer ? (
            <SectionCard title={`2. Pick ${trainer.name}'s date`}>
              <p className="muted">{month.label} · {openDays.size} open {openDays.size === 1 ? "day" : "days"}</p>
              {loaded && openDays.size === 0 ? <p>{trainer.name} has no open hours this month.</p> : null}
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
                      onClick={() => pickDay(cell.key)}
                    >
                      {cell.day}
                    </button>
                  ))}
                </div>
              </div>
            </SectionCard>
          ) : null}
          {trainer && day ? (
            <SectionCard title="3. Pick a time">
              {times.length === 0 ? (
                <p>{trainer.name} is not open on this date.</p>
              ) : (
                <label className="field">
                  <span>{fmt(`${day}T00:00:00.000Z`, "MMMM d")}</span>
                  <select value={time} onChange={(e) => { setTime(e.target.value); setReference(""); setProof(null); }}>
                    <option value="">Choose a time</option>
                    {times.map((slot) => (
                      <option key={slot.startsAt} value={slot.startsAt}>{fmt(slot.startsAt, "h:mm a")}</option>
                    ))}
                  </select>
                  <span className="field-help">You can change this. It stays inside {trainer.name}'s hours on this date, {windowLabel}.</span>
                </label>
              )}
            </SectionCard>
          ) : null}
          {trainer && time ? (
            <SectionCard title="4. Pay with the trainer QR">
              <p className="muted">Send {overview ? php(overview.sessionFeePhp) : "the session fee"} to {trainer.name} for {fmt(time, "MMM d, h:mm a")}. After you send the proof, the session waits for that trainer to approve it.</p>
              <QrImage src={trainer.qrUrl} alt={`${trainer.name} payment QR`} empty="This trainer has not uploaded a payment QR." />
              <div className="field-grid" style={{ marginTop: 16 }}>
                <label className="field">
                  <span>Purpose</span>
                  <input value={purpose} onChange={(e) => setPurpose(e.target.value)} />
                </label>
                <label className="field">
                  <span>Transaction reference number</span>
                  <input value={reference} onChange={(e) => setReference(e.target.value)} />
                  <span className="field-help">Found in your GCash/bank transfer receipt.</span>
                </label>
                <label className="field">
                  <span>Payment proof</span>
                  <input type="file" accept="image/*" onChange={(e) => setProof(e.target.files?.[0] || null)} />
                </label>
              </div>
              <button className="btn" onClick={pay} disabled={!trainer.qrUrl}>Send payment</button>
            </SectionCard>
          ) : null}
        </>
      )}
    </div>
  );
}
