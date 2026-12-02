import { useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import jsQR from "jsqr";
import type { Me } from "../../App";
import { ApiError, api } from "../../lib/api";
import { fmt } from "../../lib/time";
import { EmptyState, Modal, PageHeader, SectionCard, StatusChip, useConfirm, useToast } from "../../components/ui";

const PRESETS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "month", label: "This month" },
  { id: "custom", label: "Custom" },
] as const;

type Row = {
  id: string;
  checkedInAt: string;
  localDate: string;
  method: "qr" | "manual";
  membershipStatus: string;
  name: string;
  email: string;
  time: string;
};

type Result = {
  code: string;
  message: string;
  name?: string;
  membershipStatus?: string;
  time?: string;
};

type Person = { id: string; fullName?: string | null; email: string; role: string };

function monthText(month: string, delta: number) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, index - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthGrid(month: string) {
  const [year, index] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, index - 1, 1));
  const pad = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, index, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: pad }, () => null);
  for (let day = 1; day <= count; day += 1) {
    cells.push(`${year}-${String(index).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

function todayMonth() {
  const shifted = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

function todayDate() {
  const shifted = new Date(Date.now() + 8 * 60 * 60 * 1000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

export function AdminAttendance() {
  const me = useOutletContext<Me>();
  const notify = useToast();
  const confirmAction = useConfirm();
  const [tab, setTab] = useState<"scan" | "records">("scan");
  const [result, setResult] = useState<Result | null>(null);
  const [recent, setRecent] = useState<Row[]>([]);
  const [cameraError, setCameraError] = useState("");
  const [live, setLive] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [feedback, setFeedback] = useState(() => localStorage.getItem("fi-attendance-feedback") !== "off");
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const deviceRef = useRef("");

  async function loadRecent() {
    const data = await api<{ rows: Row[] }>("/admin/attendance?preset=today&pageSize=8");
    setRecent(data.rows);
  }

  useEffect(() => {
    loadRecent().catch(() => undefined);
    api<Person[]>("/admin/members").then(setPeople).catch(() => undefined);
    return () => stopCamera();
  }, []);

  useEffect(() => {
    const onHide = () => { if (document.hidden) stopCamera(); };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  function stopCamera() {
    generation.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setLive(false);
  }

  async function startCamera(deviceId = deviceRef.current) {
    setCameraError("");
    if (!window.isSecureContext) {
      setCameraError("The camera needs a secure page. Use https, or localhost while developing.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("This browser cannot open a camera.");
      return;
    }
    stopCamera();
    const mine = generation.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } },
      });
      if (generation.current !== mine) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      deviceRef.current = deviceId;
      const listed = await navigator.mediaDevices.enumerateDevices();
      setCameras(listed.filter((item) => item.kind === "videoinput"));
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setLive(true);
      scanLoop();
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError("The browser blocked the camera. Allow the camera for this site in the address bar, then try again.");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setCameraError("No camera was found.");
      } else if (name === "NotReadableError") {
        setCameraError("The camera is already in use by another app.");
      } else {
        setCameraError("The camera could not be started.");
      }
    }
  }

  function cue(ok: boolean) {
    if (!feedback) return;
    navigator.vibrate?.(ok ? 40 : [30, 40, 30]);
    const audio = new AudioContext();
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = ok ? 880 : 220;
    gain.gain.value = 0.04;
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.12);
    window.setTimeout(() => audio.close(), 400);
  }

  async function submitToken(token: string) {
    try {
      const row = await api<Result>("/admin/attendance/scan", { method: "POST", body: JSON.stringify({ token }) });
      setResult(row);
      cue(row.code === "checked_in");
      await loadRecent();
    } catch (error) {
      const code = error instanceof ApiError && error.code ? error.code : "invalid";
      setResult({ code, message: error instanceof Error ? error.message : "Invalid QR" });
      cue(false);
    }
  }

  function scanLoop() {
    const mine = generation.current;
    const detector = makeDetector();
    let busy = false;
    let cooldown = 0;
    const tick = async () => {
      if (generation.current !== mine) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2 && !busy && Date.now() - cooldown > 2000) {
        const token = await readCode(detector, video, canvasRef.current);
        if (token && generation.current === mine) {
          cooldown = Date.now();
          busy = true;
          await submitToken(token);
          busy = false;
        }
      }
      if (generation.current === mine) requestAnimationFrame(() => { void tick(); });
    };
    void tick();
  }

  const matches = people.filter((person) => {
    if (person.role !== "member") return false;
    const needle = query.trim().toLowerCase();
    if (!needle) return false;
    return (person.fullName || "").toLowerCase().includes(needle) || person.email.toLowerCase().includes(needle);
  }).slice(0, 6);

  return (
    <div className="page-shell">
      <PageHeader title="Attendance" description="Scan a member QR, or record a visit by hand when the camera fails." />
      <div className="preset-row no-print" role="tablist">
        <button className={tab === "scan" ? "btn" : "btn secondary"} type="button" onClick={() => setTab("scan")}>Scan</button>
        <button className={tab === "records" ? "btn" : "btn secondary"} type="button" onClick={() => { stopCamera(); setTab("records"); }}>Records</button>
      </div>
      {tab === "scan" ? (
        <>
        <div className="section-grid two">
          <SectionCard title="Camera">
            <div className="scan-stage">
              <video ref={videoRef} className="scan-video" playsInline muted />
              <canvas ref={canvasRef} hidden />
              {live ? <div className="scan-frame" aria-hidden="true" /> : null}
            </div>
            {cameraError ? <p className="flash">{cameraError}</p> : null}
            <div className="row">
              {live ? <button className="btn danger" type="button" onClick={stopCamera}>Stop camera</button> : <button className="btn" type="button" onClick={() => startCamera()}>Start camera</button>}
              {cameras.length > 1 ? (
                <button className="btn secondary" type="button" onClick={() => {
                  const index = cameras.findIndex((item) => item.deviceId === deviceRef.current);
                  const next = cameras[(index + 1) % cameras.length];
                  deviceRef.current = next?.deviceId || "";
                  startCamera(deviceRef.current);
                }}>Switch camera</button>
              ) : null}
            </div>
            <label className="check-row">
              <input
                type="checkbox"
                checked={feedback}
                onChange={(event) => {
                  setFeedback(event.target.checked);
                  localStorage.setItem("fi-attendance-feedback", event.target.checked ? "on" : "off");
                }}
              />
              <span>Beep and vibrate</span>
            </label>
            <ResultPanel result={result} />
          </SectionCard>
          <div className="stack">
            <SectionCard title="Recent check-ins">
              {recent.length === 0 ? <EmptyState title="No check-ins today" description="A successful scan shows up here." /> : (
                <div className="list-stack">
                  {recent.map((row) => (
                    <div className="list-row" key={row.id}>
                      <div>
                        <strong>{row.name}</strong>
                        <div className="muted">{row.time} · {row.method === "qr" ? "QR" : "Manual"}</div>
                      </div>
                      <span className="note">{row.membershipStatus}</span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
            <SectionCard title="Manual check-in">
              <label className="field">
                <span>Name or email</span>
                <input value={query} placeholder="Search a member" onChange={(event) => setQuery(event.target.value)} />
              </label>
              {matches.length === 0 ? <p className="note">{query.trim() ? "No matching member." : "Type a name or email."}</p> : (
                <div className="list-stack">
                  {matches.map((person) => (
                    <div className="list-row" key={person.id}>
                      <div>
                        <strong>{person.fullName?.trim() || person.email}</strong>
                        <div className="muted">{person.email}</div>
                      </div>
                      <button className="btn" type="button" onClick={async () => {
                        try {
                          const row = await api<Result>("/admin/attendance/manual", { method: "POST", body: JSON.stringify({ memberId: person.id }) });
                          setResult(row);
                          cue(row.code === "checked_in");
                          await loadRecent();
                        } catch (error) {
                          setResult({ code: "invalid", message: error instanceof Error ? error.message : "The check-in could not be saved." });
                        }
                      }}>Check in</button>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
        <DeskDevices />
        </>
      ) : (
        <Records me={me} notify={notify} confirmAction={confirmAction} />
      )}
    </div>
  );
}

function ResultPanel({ result }: { result: Result | null }) {
  if (!result) return <p className="note">Point the camera at a member QR.</p>;
  const tone = result.code === "checked_in" ? "ok" : result.code === "already_checked_in" ? "warn" : "bad";
  const title = result.code === "checked_in" ? "Checked in" : result.code === "already_checked_in" ? "Already checked in today" : result.message;
  return (
    <div className={`scan-result ${tone}`}>
      <strong>{title}</strong>
      {result.name ? <p>{result.name}</p> : null}
      {result.membershipStatus ? <p><StatusChip status={result.membershipStatus} /></p> : null}
      {result.time ? <p>{result.time}</p> : null}
    </div>
  );
}

function Records({
  me,
  notify,
  confirmAction,
}: {
  me: Me;
  notify: (text: string, kind?: "ok" | "error") => void;
  confirmAction: ReturnType<typeof useConfirm>;
}) {
  const [preset, setPreset] = useState("30d");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(todayMonth);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [day, setDay] = useState<string | null>(null);
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 1023px)").matches);

  const params = new URLSearchParams({ preset, pageSize: "100" });
  if (q.trim()) params.set("q", q.trim());
  if (method) params.set("method", method);
  if (preset === "custom") {
    if (from) params.set("from", from);
    if (to) params.set("to", to);
  }
  const key = params.toString();

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const onChange = () => setNarrow(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (preset === "custom" && (!from || !to)) {
      setLoading(false);
      return;
    }
    let stop = false;
    setLoading(true);
    api<{ rows: Row[]; total: number }>(`/admin/attendance?${key}`)
      .then((data) => { if (!stop) { setRows(data.rows); setTotal(data.total); setErr(""); } })
      .catch((error) => { if (!stop) setErr(error instanceof Error ? error.message : "Could not load attendance."); })
      .finally(() => { if (!stop) setLoading(false); });
    return () => { stop = true; };
  }, [key, preset, from, to]);

  useEffect(() => {
    api<{ days: { date: string; count: number }[] }>(`/admin/attendance/calendar?month=${month}`)
      .then((data) => {
        const next: Record<string, number> = {};
        data.days.forEach((item) => { next[item.date] = item.count; });
        setCounts(next);
      })
      .catch(() => setCounts({}));
  }, [month]);

  const max = Math.max(...Object.values(counts), 1);
  const dayRows = day ? rows.filter((row) => row.localDate === day) : [];
  const label = preset === "custom" && from && to ? `${from} to ${to}` : PRESETS.find((item) => item.id === preset)?.label || "Attendance";
  const generated = new Date().toLocaleString("en-US", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

  function openDay(date: string) {
    setDay(date);
    setPreset("custom");
    setFrom(date);
    setTo(date);
    setQ("");
    setMethod("");
  }

  async function copyRows() {
    const text = [["Date", "Time", "Member", "Email", "Membership status"], ...rows.map((row) => [row.localDate, row.time, row.name, row.email, row.membershipStatus])]
      .map((line) => line.join("\t"))
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied. Paste it into a spreadsheet.");
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      notify(ok ? "Copied. Paste it into a spreadsheet." : "The browser blocked the clipboard. Download the file instead.", ok ? "ok" : "error");
    }
  }

  const dayList = (
    <div className="stack">
      <h3>{day ? fmt(`${day}T00:00:00.000Z`, "MMM d, yyyy") : ""}</h3>
      {dayRows.length === 0 ? <p>No check-ins on this day in the current filter.</p> : dayRows.map((row) => (
        <div className="detail-card" key={row.id}>
          <div className="spread">
            <strong>{row.time}</strong>
            <span className="note">{row.method === "qr" ? "QR" : "Manual"}</span>
          </div>
          <p>{row.name}</p>
          <p className="note">{row.membershipStatus}</p>
        </div>
      ))}
    </div>
  );

  return (
    <div className="stack">
      <div className="no-print">
      <SectionCard title="Calendar">
        <div className="row">
          <button className="btn secondary" type="button" onClick={() => setMonth((value) => monthText(value, -1))}>Previous</button>
          <strong>{month}</strong>
          <button className="btn secondary" type="button" onClick={() => setMonth((value) => monthText(value, 1))}>Next</button>
          <button className="btn secondary" type="button" onClick={() => { setMonth(todayMonth()); openDay(todayDate()); }}>Today</button>
        </div>
        <div className="cal-grid" role="grid" aria-label="Check-ins by day">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <div className="cal-head" key={name}>{name}</div>)}
          {monthGrid(month).map((date, index) => date ? (
            <button
              className={`cal-day${date === todayDate() ? " is-today" : ""}`}
              type="button"
              key={date}
              style={{ background: `color-mix(in srgb, var(--color-accent) ${Math.round(((counts[date] || 0) / max) * 55)}%, var(--color-surface))` }}
              onClick={() => openDay(date)}
            >
              <span>{Number(date.slice(-2))}</span>
              <strong>{counts[date] || 0}</strong>
            </button>
          ) : <div key={`pad-${index}`} />)}
        </div>
      </SectionCard>
      </div>
      <div className="filters no-print">
        <div className="preset-row">
          {PRESETS.map((item) => (
            <button key={item.id} className={preset === item.id ? "btn" : "btn secondary"} type="button" onClick={() => setPreset(item.id)}>{item.label}</button>
          ))}
        </div>
        {preset === "custom" ? (
          <>
            <label className="field"><span>From</span><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
            <label className="field"><span>To</span><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
          </>
        ) : null}
        <label className="field"><span>Search</span><input value={q} placeholder="Name or email" onChange={(event) => setQ(event.target.value)} /></label>
        <label className="field">
          <span>Method</span>
          <select value={method} onChange={(event) => setMethod(event.target.value)}>
            <option value="">All</option>
            <option value="qr">QR</option>
            <option value="manual">Manual</option>
          </select>
        </label>
      </div>
      <div className="row no-print">
        <button className="btn secondary" type="button" onClick={() => window.print()}>Print</button>
        <button className="btn secondary" type="button" onClick={copyRows}>Copy</button>
      </div>
      {err ? <div className="flash no-print">{err}</div> : null}
      <div className="no-print">
      <SectionCard title="Check-ins">
        {loading ? <p>Loading check-ins…</p> : rows.length === 0 ? (
          <EmptyState title="No check-ins in this period" description="Scans and manual check-ins show up here." />
        ) : (
          <div className="data-scroll">
            <table className="attendance-table">
              <thead><tr><th>Date</th><th>Time</th><th>Member</th><th>Email</th><th>Membership</th><th>Method</th><th></th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.localDate}</td>
                    <td>{row.time}</td>
                    <td>{row.name}</td>
                    <td>{row.email}</td>
                    <td>{row.membershipStatus}</td>
                    <td>{row.method === "qr" ? "QR" : "Manual"}</td>
                    <td>
                      {me.role === "super_admin" ? (
                        <button className="btn danger" type="button" onClick={() => confirmAction({
                          title: "Remove check-in",
                          message: `Remove ${row.name}'s check-in on ${row.localDate} at ${row.time}? The time cannot be edited.`,
                          confirmLabel: "Remove",
                          tone: "danger",
                          reason: true,
                          reasonRequired: true,
                          reasonPlaceholder: "Why is this being removed?",
                          success: "Check-in removed",
                          run: async (reason) => {
                            await api(`/admin/attendance/${row.id}`, { method: "DELETE", body: JSON.stringify({ reason }) });
                            setRows((current) => current.filter((item) => item.id !== row.id));
                            setTotal((current) => Math.max(0, current - 1));
                          },
                        })}>Remove</button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="note">{total} check-in{total === 1 ? "" : "s"}{total > rows.length ? `. Showing ${rows.length}.` : "."}</p>
      </SectionCard>
      </div>
      <section className="print-sheet">
        <h1>Fitness Infinity</h1>
        <p>Attendance · {label}</p>
        <p>Generated {generated} (Asia/Manila)</p>
        <table className="print-table">
          <thead><tr><th>Date</th><th>Time</th><th>Member</th><th>Membership status</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}><td>{row.localDate}</td><td>{row.time}</td><td>{row.name}</td><td>{row.membershipStatus}</td></tr>
            ))}
          </tbody>
        </table>
        <p>Total {rows.length}</p>
      </section>
      {day && !narrow ? (
        <>
          <button className="person-backdrop" type="button" aria-label="Close day" onClick={() => setDay(null)} />
          <aside className="person-drawer" aria-label="Day check-ins">
            <header className="person-drawer-head">
              <h2>Check-ins</h2>
              <button className="icon-btn" type="button" aria-label="Close day" onClick={() => setDay(null)}>×</button>
            </header>
            <div className="person-drawer-body">{dayList}</div>
          </aside>
        </>
      ) : null}
      <Modal open={Boolean(day && narrow)} title="Check-ins" onClose={() => setDay(null)}>
        {dayList}
      </Modal>
    </div>
  );
}

function DeskDevices() {
  const [rows, setRows] = useState<{ id: string; label: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null }[]>([]);
  const [err, setErr] = useState("");

  function load() {
    return api<typeof rows>("/admin/attendance/desk-devices").then(setRows).catch((error) => {
      setErr(error instanceof Error ? error.message : "Could not load front-desk devices");
    });
  }

  useEffect(() => { void load(); }, []);

  return (
    <SectionCard title="Front desk devices">
      <p className="muted">On the front-desk device, sign in, open Check-in, and choose Authorize this device. Sign out afterward. Revoking a device stops it from recording attendance.</p>
      {err ? <p className="flash">{err}</p> : null}
      {rows.length === 0 ? <p className="note">No front-desk devices yet.</p> : (
        <div className="list-stack">
          {rows.map((row) => (
            <div className="list-row" key={row.id}>
              <div>
                <strong>{row.label}</strong>
                <div className="muted">{row.revokedAt ? `Revoked ${fmt(row.revokedAt)}` : row.lastUsedAt ? `Last used ${fmt(row.lastUsedAt)}` : `Authorized ${fmt(row.createdAt)}`}</div>
              </div>
              {row.revokedAt ? null : (
                <button className="btn danger" type="button" onClick={() => {
                  api(`/admin/attendance/desk-devices/${row.id}/revoke`, { method: "POST" })
                    .then(() => load())
                    .catch((error) => setErr(error instanceof Error ? error.message : "Could not revoke this device"));
                }}>Revoke</button>
              )}
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function makeDetector() {
  const host = window as Window & {
    BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]> };
  };
  if (!host.BarcodeDetector) return null;
  try {
    return new host.BarcodeDetector({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

async function readCode(
  detector: { detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]> } | null,
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement | null,
) {
  if (detector) {
    const codes = await detector.detect(video);
    return codes[0]?.rawValue || "";
  }
  if (!canvas || !video.videoWidth) return "";
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return "";
  context.drawImage(video, 0, 0);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, image.width, image.height)?.data || "";
}
