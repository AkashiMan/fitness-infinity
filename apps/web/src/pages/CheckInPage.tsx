import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { SiteChrome } from "../components/SiteChrome";
import { api, ApiError } from "../lib/api";
import { PageHeader, SectionCard, StatusChip } from "../components/ui";
import type { Me } from "../App";

type Result = {
  code: string;
  message: string;
  name?: string;
  membershipStatus?: string;
  time?: string;
};

const DESK_KEY = "fi-desk-device";

function resultTitle(result: Result) {
  if (result.code === "checked_in") return "Checked in";
  if (result.code === "already_checked_in") return "Already checked in";
  if (result.code === "expired") return "Expired QR";
  if (result.code === "reused") return "QR already used";
  return "Invalid QR";
}

export function CheckInPage({ me }: { me: Me | null }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [live, setLive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [deskToken, setDeskToken] = useState(() => localStorage.getItem(DESK_KEY) || "");
  const [authError, setAuthError] = useState("");
  const [memberAccess, setMemberAccess] = useState<"unknown" | "allowed" | "denied">(me?.role === "member" ? "unknown" : "denied");
  const deskRef = useRef(deskToken);
  deskRef.current = deskToken;
  const memberAccessRef = useRef(memberAccess);
  memberAccessRef.current = memberAccess;
  const staff = me?.role === "admin" || me?.role === "super_admin";
  const memberScan = memberAccess === "allowed";

  useEffect(() => {
    if (me?.role !== "member") return;
    api<{ allowed: boolean }>("/member/attendance/scan-access")
      .then((row) => setMemberAccess(row.allowed ? "allowed" : "denied"))
      .catch(() => setMemberAccess("denied"));
  }, [me?.role]);

  useEffect(() => () => {
    generation.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function stopCamera() {
    generation.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setLive(false);
  }

  async function startCamera() {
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
        video: { facingMode: { ideal: "environment" } },
      });
      if (generation.current !== mine) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      setLive(true);
      scanLoop(mine);
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError("The browser blocked the camera. Allow the camera for this site in the address bar, then try again.");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setCameraError("No camera was found.");
      } else {
        setCameraError("The camera could not be started.");
      }
    }
  }

  async function submitToken(token: string) {
    try {
      const row = memberAccessRef.current === "allowed"
        ? await api<Result>("/member/attendance/scan", { method: "POST", body: JSON.stringify({ token }) })
        : await api<Result>("/public/check-in", { method: "POST", body: JSON.stringify({ token, deskToken: deskRef.current }) });
      setResult(row);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403 && memberAccessRef.current !== "allowed") {
        localStorage.removeItem(DESK_KEY);
        setAuthError(error.message || "This device is no longer authorized. Please contact the administrator.");
        setDeskToken("");
        stopCamera();
        return;
      }
      const code = error instanceof ApiError && error.code ? error.code : "invalid";
      setResult({ code, message: error instanceof Error ? error.message : "Invalid QR" });
    }
  }

  async function submitImage(file: File) {
    setResult(null);
    let token = "";
    try {
      token = await readCodeFromFile(file);
    } catch {
      setResult({ code: "invalid", message: "That image could not be read." });
      return;
    }
    if (!token) {
      setResult({ code: "invalid", message: "No QR code was found in that image." });
      return;
    }
    await submitToken(token);
  }

  function scanLoop(mine: number) {
    const detector = makeDetector();
    let busy = false;
    let cooldown = 0;
    let lastToken = "";
    const tick = async () => {
      if (generation.current !== mine) return;
      const video = videoRef.current;
      if (video && video.readyState >= 2 && !busy && Date.now() - cooldown > 2000) {
        const token = await readCode(detector, video, canvasRef.current);
        if (token && token !== lastToken && generation.current === mine) {
          lastToken = token;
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

  return (
    <SiteChrome me={me}>
      <main id="content" className="page-shell">
        <PageHeader title="Check-in" description={memberScan ? "Scan a member QR. The code expires after one minute." : "An authorized front-desk device can scan a member QR. The code expires after one minute."} />
        {memberAccess === "unknown" ? <p className="note">Checking membership.</p> : null}
        {memberAccess !== "unknown" && !deskToken && !memberScan ? (
          <SectionCard title="This device is not authorized">
            <p>An ordinary visit cannot record attendance. A gym admin authorizes the front-desk device once, and that browser keeps the permission after they sign out.</p>
            {staff ? <button className="btn" type="button" onClick={() => {
              setAuthError("");
              api<{ token: string }>("/admin/attendance/desk-device", { method: "POST", body: JSON.stringify({ label: "Front desk" }) })
                .then((row) => {
                  localStorage.setItem(DESK_KEY, row.token);
                  setDeskToken(row.token);
                })
                .catch((error) => setAuthError(error instanceof Error ? error.message : "This device could not be authorized."));
            }}>Authorize this device</button> : <p className="note">Sign in as an admin on this device to authorize it.</p>}
            {authError ? <p className="flash">{authError}</p> : null}
          </SectionCard>
        ) : null}
        {deskToken || memberScan ? <SectionCard title="Camera">
          <div className="scan-stage">
            <video ref={videoRef} className="scan-video" playsInline muted />
            <canvas ref={canvasRef} hidden />
            {live ? <div className="scan-frame" aria-hidden="true" /> : null}
          </div>
          {cameraError ? <p className="flash">{cameraError}</p> : null}
          <div className="row">
            {live
              ? <button className="btn danger" type="button" onClick={stopCamera}>Stop camera</button>
              : <button className="btn" type="button" onClick={() => startCamera()}>Start camera</button>}
            <button className="btn secondary" type="button" onClick={() => fileRef.current?.click()}>Upload QR image</button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void submitImage(file);
              }}
            />
          </div>
          {!result ? <p className="note">Point the camera at a member QR.</p> : (
            <div className={`scan-result ${result.code === "checked_in" ? "ok" : result.code === "already_checked_in" ? "warn" : "bad"}`}>
              <strong>{resultTitle(result)}</strong>
              {result.message && resultTitle(result) !== result.message ? <p>{result.message}</p> : null}
              {result.name ? <p>{result.name}</p> : null}
              {result.membershipStatus ? <p><StatusChip status={result.membershipStatus} /></p> : null}
              {result.time ? <p>{result.time}</p> : null}
            </div>
          )}
          {deskToken ? <button className="btn secondary" type="button" onClick={() => { localStorage.removeItem(DESK_KEY); setDeskToken(""); stopCamera(); }}>Forget this device</button> : null}
        </SectionCard> : null}
      </main>
    </SiteChrome>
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

async function readCodeFromFile(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const detector = makeDetector();
    if (detector) {
      try {
        const codes = await detector.detect(bitmap);
        const value = codes[0]?.rawValue || "";
        if (value) return value;
      } catch {
        // Some browsers reject an image bitmap. The canvas decoder below still runs.
      }
    }
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return "";
    context.drawImage(bitmap, 0, 0);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height)?.data || "";
  } finally {
    bitmap.close();
  }
}
