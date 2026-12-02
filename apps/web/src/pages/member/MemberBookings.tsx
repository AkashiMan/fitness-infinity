import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ApiError, api, php, readCache } from "../../lib/api";
import { startsThatFit } from "../../lib/sessionRange";
import { fmt, sessionStatusLabel } from "../../lib/time";
import { Modal, PageHeader, QrImage, SectionCard, SkeletonList, SkeletonStats, StatTile, StatusChip, useConfirm } from "../../components/ui";
import { pesoCents, splitEmergencyFee } from "../../lib/emergencyShare";

export function MemberBookings({
  embedded = false,
  onOpenBook,
  onRows,
  focusId = null,
  revision = 0,
}: {
  embedded?: boolean;
  onOpenBook?: () => void;
  onRows?: (rows: { status: string }[]) => void;
  focusId?: string | null;
  revision?: number;
} = {}) {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/member/appointments") ?? []);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [references, setReferences] = useState<Record<string, string>>({});
  const [slots, setSlots] = useState<Record<string, any[]>>({});
  const [moving, setMoving] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [emergency, setEmergency] = useState(false);
  const confirmAction = useConfirm();
  const [loaded, setLoaded] = useState(() => readCache("/member/appointments") !== undefined);

  async function load() {
    setRows(await api<any[]>("/member/appointments"));
    setLoaded(true);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, [revision]);
  useEffect(() => { onRows?.(rows); }, [rows, onRows]);
  useEffect(() => {
    if (!focusId) return;
    document.getElementById(`booking-${focusId}`)?.scrollIntoView({ block: "start" });
  }, [focusId, rows]);

  const waiting = (status: string) => ["awaiting_payment", "verifying", "paid"].includes(status);
  const movable = (status: string, endsAt: string) =>
    !waiting(status) && !["completed", "cancelled", "expired", "no_show"].includes(status) && new Date(endsAt) > new Date();
  const open = rows.filter((booking) => !["cancelled", "expired", "completed", "no_show"].includes(booking.status));
  const awaiting = rows.filter((booking) => booking.status === "awaiting_payment");
  const next = open.find((booking) => new Date(booking.startsAt) >= new Date());
  const cancelling = rows.find((booking) => booking.id === cancelId) || null;
  const reasonOk = reason.trim().length >= 5 && reason.trim().length <= 300;

  function openCancel(id: string) {
    setCancelId(id);
    setReason("");
    setEmergency(false);
    setErr("");
  }

  function cancelCopy(booking: any) {
    const paid = booking.payment?.status === "verified";
    const hours = Number(booking.cancellationRefundHours ?? 24);
    const inside = new Date(booking.startsAt).getTime() - Date.now() < hours * 60 * 60 * 1000;
    if (paid && !inside) return "Full refund";
    if (paid && inside && emergency) {
      const split = splitEmergencyFee(Number(booking.payment.amountPhp), Number(booking.emergencyTrainerSharePercent ?? 0));
      return `Emergency request: admin reviews. Refund would be about ${pesoCents(split.refundAmountPhp)}`;
    }
    return "No refund";
  }

  return (
    <div className="page-shell">
      {embedded ? null : (
        <PageHeader
          kicker="Sessions"
          title="My bookings"
          description="Pay from the calendar with the trainer QR. The trainer approves that payment. A hold that still needs a proof can be finished here, and a future session can move to another open slot."
        />
      )}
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
            {onOpenBook ? (
              <button type="button" className="btn secondary" onClick={onOpenBook}>Open calendar</button>
            ) : (
              <Link className="btn secondary" to="/member/book">Open calendar</Link>
            )}
          </article>
        </div>
      ) : (
        <div className="price-grid">
          {rows.map((a) => (
            <article className="price-card" id={`booking-${a.id}`} key={a.id}>
              <div className="session-head">
                <h2>{a.trainer.profile.fullName || a.trainer.profile.email}</h2>
                {a.cancellationRequest?.status === "pending" ? (
                  <span className="chip warn">Cancellation pending</span>
                ) : (
                  <StatusChip status={sessionStatusLabel(a.status, a.startsAt)} />
                )}
              </div>
              <p className="price-desc">{a.purpose}</p>
              <div className="price-figure">{php(a.payment?.amountPhp || 0)}</div>
              <div className="muted">{fmt(a.startsAt)} – {fmt(a.endsAt, "h:mm a")}</div>
              <ul className="price-benefits">
                <li>Goal {a.memberGoal}</li>
                {a.payment?.reference ? <li>Reference {a.payment.reference}</li> : null}
                {a.cancelReason || a.payment?.rejectReason ? <li>Reason: {a.cancelReason || a.payment.rejectReason}</li> : null}
                {a.payment?.refund ? <li>Owed to you: {php(a.payment.refund.amountPhp)}. Status: {a.payment.refund.status}. {a.payment.refund.reason || ""}</li> : null}
              </ul>
              {a.status === "awaiting_payment" ? (
                <>
                  <QrImage src={a.sessionQrUrl} alt="Trainer payment QR" empty="This trainer has not uploaded a payment QR." />
                  {a.paymentAccountName ? <p>Account name: {a.paymentAccountName}</p> : null}
                  <label className="field">
                    <span>Transaction reference number</span>
                    <input value={references[a.id] || ""} onChange={(e) => setReferences({ ...references, [a.id]: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Payment proof</span>
                    <input type="file" accept="image/*" onChange={(e) => setFiles({ ...files, [a.id]: e.target.files?.[0] || null })} />
                  </label>
                  <button className="btn secondary" onClick={() => {
                    const proof = files[a.id];
                    const reference = (references[a.id] || "").trim();
                    if (!proof || !reference) { setErr("Payment proof and a transaction reference number are required"); return; }
                    confirmAction({
                      title: "Submit payment",
                      message: "Are you sure you want to submit this payment?",
                      confirmLabel: "Submit",
                      tone: "primary",
                      success: "Payment submitted",
                      run: async () => {
                        try {
                          const body = new FormData();
                          body.append("reference", reference);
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
                              if (error instanceof ApiError && error.status === 409) {
                                const from = new Date();
                                const to = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
                                const nextSlots = await api<any[]>(`/member/slots?trainerId=${a.trainerId}&from=${from.toISOString()}&to=${to.toISOString()}`).catch(() => []);
                                setSlots({ ...slots, [a.id]: nextSlots });
                              }
                              throw new Error(message);
                            }
                          },
                        });
                      }}>
                        <option value="">Choose a new start</option>
                        {startsThatFit(slots[a.id] || [], new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()).map((slot) => (
                          <option key={slot.startsAt} value={slot.startsAt}>{fmt(slot.startsAt)} – {fmt(new Date(new Date(slot.startsAt).getTime() + new Date(a.endsAt).getTime() - new Date(a.startsAt).getTime()), "h:mm a")}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </>
              ) : null}
              {a.status === "approved" ? (
                <button className="btn danger" onClick={() => openCancel(a.id)}>Cancel</button>
              ) : null}
            </article>
          ))}
        </div>
      )}
      <Modal
        open={Boolean(cancelling)}
        title="Cancel booking"
        onClose={() => setCancelId(null)}
        dirty={reason.trim().length > 0}
        footer={(requestClose) => (
          <>
            <button className="btn quiet" type="button" onClick={requestClose}>Keep booking</button>
            <button className="btn danger" type="button" disabled={!reasonOk} onClick={async () => {
              if (!cancelling || !reasonOk) return;
              const hours = Number(cancelling.cancellationRefundHours ?? 24);
              const askEmergency = emergency && cancelling.payment?.status === "verified" && new Date(cancelling.startsAt).getTime() - Date.now() < hours * 60 * 60 * 1000;
              try {
                await api(`/member/appointments/${cancelling.id}/cancel`, {
                  method: "POST",
                  body: JSON.stringify({ reason: reason.trim(), emergency: askEmergency }),
                });
                setCancelId(null);
                setReason("");
                setEmergency(false);
                setErr("");
                await load();
              } catch (e) {
                setErr(e instanceof Error ? e.message : "Cancel failed");
              }
            }}>Cancel booking</button>
          </>
        )}
      >
        {cancelling ? (
          <>
            <label className="field">
              <span>Reason</span>
              <textarea value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
              <span className="field-help">Don't include medical details you don't want the gym to keep.</span>
            </label>
            {cancelling.payment?.status === "verified" && new Date(cancelling.startsAt).getTime() - Date.now() < Number(cancelling.cancellationRefundHours ?? 24) * 60 * 60 * 1000 ? (
              <label className="field">
                <span>This is an emergency</span>
                <input type="checkbox" checked={emergency} onChange={(e) => setEmergency(e.target.checked)} />
              </label>
            ) : null}
            <p>{cancelCopy(cancelling)}</p>
          </>
        ) : null}
      </Modal>
    </div>
  );
}
