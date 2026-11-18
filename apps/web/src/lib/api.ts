import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

let current: Session | null = null;
let booted: Promise<void> | null = null;

function bootSession() {
  if (!booted) {
    booted = supabase.auth.getSession().then(({ data }) => {
      current = data.session;
    });
    supabase.auth.onAuthStateChange((_event, session) => {
      current = session;
    });
  }
  return booted;
}

export async function ensureSession() {
  await bootSession();
  return current;
}

const CACHE_TTL_MS = 20_000;
const cache = new Map<string, { at: number; data: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

function cacheable(path: string, method: string) {
  return method === "GET" && (path.startsWith("/member/") || path.startsWith("/trainer/") || path.startsWith("/admin/"));
}

function freshEntry(path: string) {
  const entry = cache.get(path);
  if (!entry) return undefined;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(path);
    return undefined;
  }
  return entry;
}

export function readCache<T>(path: string): T | undefined {
  return freshEntry(path)?.data as T | undefined;
}

function dropCache(path: string) {
  const prefix = path.startsWith("/trainer/") ? "/trainer/" : path.startsWith("/member/") ? "/member/" : path.startsWith("/admin/") ? "/admin/" : "";
  if (!prefix) return;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export function prefetch(paths: string[]) {
  for (const path of paths) {
    void api(path).catch(() => undefined);
  }
}

async function authorizedFetch(path: string, init: RequestInit, retry: boolean): Promise<Response> {
  await bootSession();
  const headers = new Headers(init.headers);
  if (current?.access_token) headers.set("Authorization", `Bearer ${current.access_token}`);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const apiOrigin = String(import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
  const res = await fetch(`${apiOrigin}/api${path}`, { ...init, headers, cache: "no-store" });
  if (res.status === 401 && !retry) {
    const { data } = await supabase.auth.getSession();
    current = data.session;
    return authorizedFetch(path, init, true);
  }
  return res;
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method || "GET").toUpperCase();
  if (cacheable(path, method)) {
    const pending = inflight.get(path);
    if (pending) return pending as Promise<T>;
    const hit = freshEntry(path);
    if (hit) return hit.data as T;
    const request = requestJson<T>(path, init).then((data) => {
      cache.set(path, { at: Date.now(), data });
      inflight.delete(path);
      return data;
    }).catch((error) => {
      inflight.delete(path);
      throw error;
    });
    inflight.set(path, request);
    return request;
  }
  const data = await requestJson<T>(path, init);
  if (method !== "GET") dropCache(path);
  return data;
}

async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
  const res = await authorizedFetch(path, init, false);
  const text = await res.text();
  let json: { message?: unknown; error?: string; appointments?: unknown; code?: unknown } | null = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(plainResponse(text));
    }
  }
  if (!res.ok) {
    const message = errorMessage(json, res.statusText);
    const appointments = readAppointments(json);
    throw new ApiError(message, res.status, appointments, typeof json?.code === "string" ? json.code : undefined);
  }
  return json as T;
}

export class ApiError extends Error {
  status: number;
  appointments: { memberName: string; startsAt: string }[];
  code?: string;

  constructor(message: string, status: number, appointments: { memberName: string; startsAt: string }[] = [], code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.appointments = appointments;
    this.code = code;
  }
}

function plainResponse(text: string) {
  const plain = text.replace(/\s+/g, " ").trim();
  if (plain.startsWith("<")) return "The server did not return the expected data.";
  return plain.slice(0, 180) || "The server did not return the expected data.";
}

function errorMessage(json: { message?: unknown; error?: string } | null, fallback: string) {
  const message = json?.message;
  if (Array.isArray(message)) return message.map(String).join(" ");
  if (typeof message === "string" && message.trim()) return message;
  return json?.error || fallback || "Something went wrong";
}

function readAppointments(json: { appointments?: unknown } | null) {
  if (!json || !Array.isArray(json.appointments)) return [];
  return json.appointments.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { memberName?: unknown; startsAt?: unknown };
    if (typeof row.memberName !== "string" || typeof row.startsAt !== "string") return [];
    return [{ memberName: row.memberName, startsAt: row.startsAt }];
  });
}

export async function download(path: string) {
  const res = await authorizedFetch(path, { method: "GET" }, false);
  if (!res.ok) {
    const text = await res.text();
    let json: { message?: unknown; error?: string } | null = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        throw new ApiError(plainResponse(text), res.status);
      }
    }
    throw new ApiError(errorMessage(json, res.statusText), res.status);
  }
  const blob = await res.blob();
  const headerCount = Number(res.headers.get("X-Report-Rows"));
  const match = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  const name = match?.[1] || "fitness-infinity-report";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return Number.isFinite(headerCount) ? headerCount : 0;
}

export const php = (n: number | string) => {
  const value = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(value)) return "₱—";
  return `₱${value.toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};
