const STORAGE_KEY = "fi-session";
const SIGNUP_CODE_KEY = "fi-signup-code";

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_at: number;
};

const listeners = new Set<() => void>();

function origin() {
  return String(import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
}

function readStored(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.access_token || !parsed.refresh_token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function readSession() {
  return readStored();
}

export function writeSession(session: Session | null) {
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  else localStorage.removeItem(STORAGE_KEY);
  for (const listener of listeners) listener();
}

export function onSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function authMessage(res: Response) {
  const text = await res.text();
  if (!text) return res.statusText || "Could not sign in";
  try {
    const json = JSON.parse(text) as { message?: unknown };
    if (Array.isArray(json.message)) return json.message.map(String).join(" ");
    if (typeof json.message === "string" && json.message.trim()) return json.message;
  } catch {
    return text.replace(/\s+/g, " ").trim().slice(0, 180);
  }
  return res.statusText || "Could not sign in";
}

function storeTokens(body: { access_token?: string; refresh_token?: string; expires_in?: number }) {
  if (!body.access_token || !body.refresh_token) return null;
  const session: Session = {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    expires_at: Date.now() + Number(body.expires_in || 3600) * 1000,
  };
  writeSession(session);
  return session;
}

export async function signIn(email: string, password: string) {
  const res = await fetch(`${origin()}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const error = new Error(await authMessage(res)) as Error & { status?: number };
    error.status = res.status;
    return error;
  }
  const session = storeTokens(await res.json());
  if (!session) return new Error("Could not sign in");
  return null;
}

export async function signOut() {
  const current = readStored();
  writeSession(null);
  if (!current?.refresh_token) return;
  await fetch(`${origin()}/api/auth/logout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: current.refresh_token }),
  }).catch(() => undefined);
}

let refreshing: Promise<Session | null> | null = null;

export function refreshSession() {
  if (!refreshing) {
    refreshing = refreshOnce().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function refreshOnce() {
  const current = readStored();
  if (!current?.refresh_token) return null;
  const res = await fetch(`${origin()}/api/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: current.refresh_token }),
  });
  if (!res.ok) {
    writeSession(null);
    return null;
  }
  return storeTokens(await res.json());
}

export async function ensureSession() {
  const current = readStored();
  if (!current) return null;
  if (current.expires_at - Date.now() < 15_000) return refreshSession();
  return current;
}

export function beginSignupCode() {
  sessionStorage.setItem(SIGNUP_CODE_KEY, "1");
}

export function awaitingSignupCode() {
  return sessionStorage.getItem(SIGNUP_CODE_KEY) === "1";
}

export function finishSignupCode() {
  sessionStorage.removeItem(SIGNUP_CODE_KEY);
}
