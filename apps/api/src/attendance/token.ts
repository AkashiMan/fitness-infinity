import { createHmac, randomBytes, timingSafeEqual } from "crypto";

const TTL_MS = 60_000;
const hits = new Map<string, number[]>();
const spent = new Map<string, number>();

export function signAttendanceToken(memberId: string, secret: string, now = Date.now(), nonce = randomBytes(9).toString("base64url")) {
  const payload = Buffer.from(JSON.stringify({ m: memberId, e: now + TTL_MS, n: nonce })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return { token: `${payload}.${signature}`, expiresAt: new Date(now + TTL_MS).toISOString() };
}

export function readAttendanceToken(token: string, secret: string, now = Date.now()):
  | { ok: true; memberId: string }
  | { ok: false; code: "expired" | "invalid" } {
  const parts = String(token || "").split(".");
  if (parts.length !== 2 || !secret) return { ok: false, code: "invalid" };
  const [payload, signature] = parts;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return { ok: false, code: "invalid" };
  let body: { m?: unknown; e?: unknown };
  try {
    body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, code: "invalid" };
  }
  if (typeof body.m !== "string" || !body.m || typeof body.e !== "number") return { ok: false, code: "invalid" };
  if (body.e <= now) return { ok: false, code: "expired" };
  return { ok: true, memberId: body.m };
}

export function consumeAttendanceToken(token: string, secret: string, now = Date.now()):
  | { ok: true; memberId: string }
  | { ok: false; code: "expired" | "invalid" | "reused" } {
  const read = readAttendanceToken(token, secret, now);
  if (!read.ok) return read;
  const nonce = tokenNonce(token);
  if (!nonce) return { ok: false, code: "invalid" };
  for (const [key, expiresAt] of spent) {
    if (expiresAt <= now) spent.delete(key);
  }
  if (spent.has(nonce)) return { ok: false, code: "reused" };
  spent.set(nonce, now + TTL_MS);
  return read;
}

function tokenNonce(token: string) {
  try {
    const payload = token.split(".")[0] || "";
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { n?: unknown };
    return typeof body.n === "string" && body.n ? body.n : "";
  } catch {
    return "";
  }
}

export function allowAttendanceToken(memberId: string, now = Date.now()) {
  const recent = (hits.get(memberId) || []).filter((at) => now - at < 60_000);
  if (recent.length >= 30) {
    hits.set(memberId, recent);
    return false;
  }
  recent.push(now);
  hits.set(memberId, recent);
  return true;
}

export function resetAttendanceTokenLimit() {
  hits.clear();
  spent.clear();
}
