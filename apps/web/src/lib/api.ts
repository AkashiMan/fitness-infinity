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
  let json: { message?: string; error?: string } | null = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(text.replace(/\s+/g, " ").slice(0, 180));
    }
  }
  if (!res.ok) {
    throw new Error(json?.message || json?.error || res.statusText);
  }
  return json as T;
}

export function referenceError(value: string) {
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9]{6,30}$/.test(trimmed)) {
    return "Transaction reference number must be 6 to 30 letters or numbers.";
  }
  return "";
}

export const php = (n: number | string) => {
  const value = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(value)) return "₱—";
  return `₱${value.toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
};
