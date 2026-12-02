import { useEffect, useState } from "react";
import { api, php, readCache } from "../../lib/api";
import { pesoCents } from "../../lib/emergencyShare";
import { fmt, sessionStatusLabel } from "../../lib/time";
import { EmptyState, Modal, PageHeader, SectionCard, SkeletonList, StatusChip } from "../../components/ui";

export function TrainerAppointments() {
  const [rows, setRows] = useState<any[]>(() => readCache<any[]>("/trainer/appointments") ?? []);
  const [err, setErr] = useState("");
  const [loaded, setLoaded] = useState(() => readCache("/trainer/appointments") !== undefined);
  const [openId, setOpenId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  async function load() {
    setRows(await api<any[]>("/trainer/appointments"));
    setLoaded(true);
  }
  useEffect(() => { load().catch((e) => setErr(e.message)); }, []);

  const selected = rows.find((row) => row.id === openId) || null;
  const noteOk = note.trim().length >= 5 && note.trim().length <= 300;

  function openReview(row: { id: string }) {
    setOpenId(row.id);
    setNote("");
    setErr("");
  }

  async function act(path: string, approve?: boolean, reason?: string) {
    try {
      await api(path, {
        method: "POST",
        body: approve === undefined ? undefined : JSON.stringify({ approve, reason: approve ? undefined : reason }),
      });
      setErr("");
      setOpenId(null);
      setNote("");
      await load();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed";
      setErr(message);
      throw new Error(message);
    }
  }

  return (
    <div className="page-shell">
      <PageHeader kicker="Schedule" title="View Sessions" description="Member bookings appear here. Open one to accept the session, or reject it with a reason." />
      {err && !selected ? <div className="flash">{err}</div> : null}
      <SectionCard title="Sessions">
        {!loaded ? (
          <SkeletonList rows={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="No appointments" description="Member bookings assigned to you will appear here." />
        ) : (
          <div className="data-scroll">
          <div className="list-stack">
            {rows.map((a) => (
              <button className="list-row session-card" type="button" key={a.id} onClick={() => openReview(a)}>
                <div className="session-main">
                  <div className="session-head">
                    <strong>{fmt(a.startsAt)} – {fmt(a.endsAt, "h:mm a")}</strong>
                    <StatusChip status={sessionStatusLabel(a.status, a.startsAt)} />
                  </div>
                  <div className="muted">{a.member.fullName || a.member.email} · {a.purpose} · goal {a.memberGoal}</div>
                  <div className="muted">Payment {a.payment?.status} · {php(a.payment?.amountPhp || 0)}</div>
                  {a.status === "verifying" ? <div>Ready for review</div> : null}
                </div>
              </button>
            ))}
          </div>
          </div>
        )}
      </SectionCard>
      <Modal
        open={Boolean(selected)}
        title="Review booking"
        dirty={note.trim().length > 0}
        onClose={() => { setOpenId(null); setNote(""); setErr(""); }}
        footer={selected ? (
          <>
            {selected.status === "verifying" ? (
              <>
                <button className="btn success" type="button" onClick={() => act(`/trainer/appointments/${selected.id}/review`, true)}>Accept session</button>
                <button className="btn danger" type="button" disabled={!noteOk} onClick={() => act(`/trainer/appointments/${selected.id}/review`, false, note.trim())}>Reject session</button>
              </>
            ) : null}
            {selected.status === "approved" && new Date(selected.endsAt) <= new Date() ? (
              <button className="btn" type="button" onClick={() => act(`/trainer/appointments/${selected.id}/complete`)}>Complete</button>
            ) : null}
            {selected.status === "approved" ? (
              <button className="btn secondary" type="button" onClick={() => act(`/trainer/appointments/${selected.id}/no-show`)}>Mark no-show</button>
            ) : null}
            {!["completed", "cancelled", "expired", "no_show", "verifying"].includes(selected.status) ? (
              <button className="btn danger" type="button" onClick={() => act(`/trainer/appointments/${selected.id}/cancel`)}>Cancel session</button>
            ) : null}
            <button className="btn quiet" type="button" onClick={() => { setOpenId(null); setNote(""); setErr(""); }}>Close</button>
          </>
        ) : null}
      >
        {selected ? (
          <>
            {err ? <div className="flash">{err}</div> : null}
            <div className="review-person">
              {selected.memberAvatarUrl ? <img className="profile-photo" src={selected.memberAvatarUrl} alt="" /> : null}
              <div>
                <strong>{selected.member.fullName || selected.member.email}</strong>
                <p className="muted">{fmt(selected.startsAt)} – {fmt(selected.endsAt, "h:mm a")}</p>
              </div>
              <StatusChip status={sessionStatusLabel(selected.status, selected.startsAt)} />
            </div>
            <p>{selected.purpose}</p>
            <p className="muted">Goal {selected.memberGoal}</p>
            <p className="muted">Payment {selected.payment?.status || "none"} · {php(selected.payment?.amountPhp || 0)}</p>
            {selected.payment?.reference ? <p className="muted">Reference {selected.payment.reference}</p> : null}
            {selected.duplicateReference || selected.duplicateProof ? <div className="flash">Duplicate</div> : null}
            {selected.proofUrl ? <img className="review-proof" src={selected.proofUrl} alt="Payment proof" /> : null}
            {selected.status === "awaiting_payment" ? <p>No payment proof yet. You can accept or reject this session after the member sends proof.</p> : null}
            {selected.status === "verifying" ? (
              <label className="field">
                <span>Reason for rejecting</span>
                <textarea rows={4} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tell the member why this booking is rejected" />
                <span className="field-help">Required only when you reject. 5 to 300 characters.</span>
              </label>
            ) : null}
            {selected.cancelReason || selected.payment?.rejectReason ? <p>Reason: {selected.cancelReason || selected.payment.rejectReason}</p> : null}
            {selected.status === "cancelled" && (selected.cancellationRequest || Number(selected.trainerSharePhp) > 0) ? (
              <p className="muted">{selected.cancellationRequest?.status === "pending" ? "Share if approved" : "Your share"} {pesoCents(selected.trainerSharePhp)}</p>
            ) : null}
          </>
        ) : null}
      </Modal>
    </div>
  );
}
