import { createHash, randomBytes } from "crypto";
import jwt from "jsonwebtoken";

export const ACCESS_SECONDS = 60 * 60;
const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;

export type AccessClaims = {
  sub: string;
  email: string;
  sv: number;
};

export function authSecret() {
  return process.env.JWT_SECRET?.trim() || "";
}

export function signAccess(input: { id: string; email: string; sessionVersion: number }) {
  const secret = authSecret();
  if (!secret) throw new Error("Server auth is not configured");
  return jwt.sign(
    { sub: input.id, email: input.email, sv: input.sessionVersion },
    secret,
    { expiresIn: ACCESS_SECONDS },
  );
}

export function readAccess(token: string): AccessClaims | null {
  const secret = authSecret();
  if (!secret || !token) return null;
  try {
    const payload = jwt.verify(token, secret);
    if (!payload || typeof payload !== "object") return null;
    const sub = typeof payload.sub === "string" ? payload.sub : "";
    const email = typeof payload.email === "string" ? payload.email : "";
    const sv = typeof payload.sv === "number" ? payload.sv : Number.NaN;
    if (!sub || !email || !Number.isInteger(sv)) return null;
    return { sub, email, sv };
  } catch {
    return null;
  }
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newRefreshToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + REFRESH_MS) };
}
