import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, php, readCache, referenceError } from "../../lib/api";
import { fmt } from "../../lib/time";
import { PageHeader, QrImage, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip, useConfirm } from "../../components/ui";

export function MemberBookings() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/member/appointments") ?? []);
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [slots, setSlots] = useState<Record<string, any[]>>({});
  const [moving, setMoving] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [mayaBusy, setMayaBusy] = useState("");
  const confirmAction = useConfirm();
  const [loaded, setLoaded] = useState(() => readCache("/member/appointments") !== undefined);

  async function load() {
    setRows(await api<any[]>("/member/appointments"));
    setLoaded(true);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  const movable = (status: string, endsAt: string) =>
    !["completed", "cancelled", "expired", "no_show"].includes(status) && new Date(endsAt) > new Date();
  const open = rows.filter((booking) => !["cancelled", "expired", "completed", "no_show"].includes(booking.status));
  const awaiting = rows.filter((booking) => booking.status === "awaiting_payment");
  const next = open.find((booking) => new Date(booking.startsAt) >= new Date());

  return (
    <div className="page-shell">
      <PageHeader
        kicker="Sessions"
        title="My bookings"
        description="Send the transaction reference number and proof while the hold is open. The trainer reviews that session payment. You can move a future session to another open slot."
      />
      {err ? <div className="flash">{err}</div> : null}
      {!loaded ? <SkeletonStats count={3} /> : (
      <div className="stat-grid">
        <StatTile label="Open bookings" value={loaded ? open.length : "—"} hint="Still on your schedule" />
        <StatTile label="Awaiting payment" value={loaded ? awaiting.length : "—"} hint="Proof not sent yet" />
        <StatTile label="Next session" value={next ? fmt(next.startsAt, "MMM d") : "None"} hint={next ? fmt(next.startsAt, "h:mm a") : "Book a slot from the calendar"} />
      </div>
      )}
      {!loaded ? (
        <SectionCard title="Sessions">
          <SkeletonList rows={3} />
        </SectionCard>
      ) : rows.length === 0 ? (
        <div className="price-grid">
          <article className="price-card">
            <h2>No bookings yet</h2>
            <p className="price-desc">Book a slot from the calendar and it will show up here.</p>
            <Link className="btn secondary" to="/member/calendar">Open calendar</Link>
          </article>
        </div>
      ) : (
        <div className="price-grid">
          {rows.map((a) => (
            <article className="price-card" key={a.id}>
              <div className="session-head">
                <h2>{a.trainer.profile.fullName || a.trainer.profile.email}</h2>
                <StatusChip status={a.status} />
              </div>
              <p className="price-desc">{a.purpose}</p>
              <div className="price-figure">{php(a.payment?.amountPhp || 0)}</div>
              <div className="muted">{fmt(a.startsAt)}</div>
              <ul className="price-benefits">
                <li>Goal {a.memberGoal}</li>
                <li>Payment {a.payment?.status || "none"}</li>
                {a.payment?.reference ? <li>Transaction reference number {a.payment.reference}</li> : null}
                {a.payment?.refund ? <li>Owed to you: {php(a.payment.refund.amountPhp)}. Status: {a.payment.refund.status}. {a.payment.refund.reason || ""}</li> : null}
              </ul>
              {a.status === "awaiting_payment" ? (
                <>
                  {a.mayaEnabled ? (
                    <button className="btn" disabled={mayaBusy === a.id} onClick={async () => {
                      setErr("");
                      setMayaBusy(a.id);
                      try {
                        const result = await api<{ redirectUrl: string }>(`/member/appointments/${a.id}/maya`, { method: "POST" });
                        const page = new URL(result.redirectUrl);
                        if (page.protocol !== "https:" || !["payments-web-sandbox.paymaya.com", "payments-web-sandbox.maya.ph"].includes(page.hostname)) {
                          throw new Error("Maya sandbox did not return a hosted payment page");
                        }
                        window.location.assign(page.toString());
                      } catch (e) {
                        setErr(e instanceof Error ? e.message : "Could not start Maya");
                        setMayaBusy("");
                      }
                    }}>Pay with Maya</button>
                  ) : null}
                  <QrImage src={a.sessionQrUrl} alt="Session payment QR" empty="Upload your gym's real payment QR" />
                  {a.paymentAccountName ? <p>Account name: {a.paymentAccountName}</p> : null}
                  <div className="field-grid">
                  <label className="field">
                    <span>Transaction reference number</span>
                    <input value={refs[a.id] || ""} onChange={(e) => setRefs({ ...refs, [a.id]: e.target.value })} />
                    <span className="field-help">Found in your GCash/bank transfer receipt.</span>
                  </label>
                  <label className="field">
                    <span>Payment proof</span>
                    <input type="file" accept="image/*" onChange={(e) => setFiles({ ...files, [a.id]: e.target.files?.[0] || null })} />
                  </label>
                  </div>
                  <button className="btn secondary" onClick={() => {
                    const proof = files[a.id];
                    if (!proof) { setErr("Payment proof is required"); return; }
                    const invalid = referenceError(refs[a.id] || "");
                    if (invalid) { setErr(invalid); return; }
                    confirmAction({
                      title: "Submit payment",
                      message: "Are you sure you want to submit this payment?",
                      confirmLabel: "Submit",
                      tone: "primary",
                      success: "Payment submitted",
                      run: async () => {
                        try {
                          const body = new FormData();
                          body.append("reference", (refs[a.id] || "").trim());
                          body.append("file", proof);
                          await api(`/member/appointments/${a.id}/reference`, { method: "POST", body });
                          setErr("");
                          await load();
                        } catch (e) {
                          const message = e instanceof Error ? e.message : "Failed";
                          setErr(message);
                          throw new Error(message);
                        }
                      },
                    });
                  }}>Submit for trainer review</button>
                </>
              ) : null}
              {movable(a.status, a.endsAt) ? (
                <>
                  <button className="btn price-choose" onClick={async () => {
                    if (moving === a.id) { setMoving(null); return; }
                    const from = new Date();
                    const to = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
                    const nextSlots = await api<any[]>(`/member/slots?trainerId=${a.trainerId}&from=${from.toISOString()}&to=${to.toISOString()}`);
                    setSlots({ ...slots, [a.id]: nextSlots });
                    setMoving(a.id);
                  }}>{moving === a.id ? "Close reschedule" : "Reschedule"}</button>
                  {moving === a.id ? (
                    <label className="field">
                      <span>New slot</span>
                      <select defaultValue="" onChange={(e) => {
                        const startsAt = e.target.value;
                        e.target.value = "";
                        if (!startsAt) return;
                        confirmAction({
                          title: "Reschedule session",
                          message: "Are you sure you want to move this session?",
                          confirmLabel: "Reschedule",
                          tone: "primary",
                          success: "Session moved",
                          run: async () => {
                            try {
                              await api(`/member/appointments/${a.id}/reschedule`, { method: "POST", body: JSON.stringify({ startsAt }) });
                              setMoving(null);
                              await load();
                            } catch (error) {
                              const message = error instanceof Error ? error.message : "Could not move the session";
                              setErr(message);
                              throw new Error(message);
                            }
                          },
                        });
                      }}>
                        <option value="">Choose a new slot</option>
                        {(slots[a.id] || []).map((slot) => (
                          <option key={slot.startsAt} value={slot.startsAt}>{fmt(slot.startsAt)}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </>
              ) : null}
              {["awaiting_payment", "verifying", "paid", "approved"].includes(a.status) ? (
                <button className="btn danger" onClick={() => confirmAction({
                  title: "Cancel booking",
                  message: "Are you sure you want to cancel this session?",
                  confirmLabel: "Cancel booking",
                  tone: "danger",
                  success: "Booking cancelled",
                  run: async () => {
                    try { await api(`/member/appointments/${a.id}/cancel`, { method: "POST" }); await load(); }
                    catch (e) {
                      const message = e instanceof Error ? e.message : "Cancel failed";
                      setErr(message);
                      throw new Error(message);
                    }
                  },
                })}>Cancel</button>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
