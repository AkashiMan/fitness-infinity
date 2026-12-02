import { Pool } from "pg";
import { pgBridgeStream } from "./pg-bridge-stream";

let pool: Pool | null = null;

export function authPool() {
  if (pool) return pool;
  const connectionString = process.env.SUPABASE_DATABASE_URL?.trim() || process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim() || "";
  if (!connectionString) throw new Error("SUPABASE_DATABASE_URL is not set");
  const bridgeUrl = process.env.PG_BRIDGE_URL?.trim() || "";
  const bridgeSecret = process.env.BRIDGE_SECRET?.trim() || "";
  const bridge = Boolean(bridgeUrl && bridgeSecret);
  pool = new Pool({
    connectionString,
    max: bridge ? 2 : 4,
    idleTimeoutMillis: bridge ? 20_000 : undefined,
    connectionTimeoutMillis: bridge ? 10_000 : 20_000,
    ssl: /supabase\.(com|co)\b/i.test(connectionString) ? { rejectUnauthorized: false } : undefined,
    stream: bridge ? pgBridgeStream(bridgeUrl, bridgeSecret) : undefined,
  });
  return pool;
}

export async function countAuthUsers(email: string) {
  const rows = await authPool().query<{ n: number }>("SELECT count(*)::int AS n FROM auth.users WHERE lower(email) = $1", [email]);
  return Number(rows.rows[0]?.n ?? 0);
}

export async function findAuthUserId(email: string) {
  const rows = await authPool().query<{ id: string }>("SELECT id FROM auth.users WHERE lower(email) = $1 LIMIT 1", [email]);
  return rows.rows[0]?.id ?? null;
}

export async function readReauthToken(userId: string) {
  const users = await authPool().query<{ token: string | null }>(
    "SELECT reauthentication_token AS token FROM auth.users WHERE id = $1::uuid",
    [userId],
  );
  if (users.rows[0]?.token) return users.rows[0].token;
  const tokens = await authPool().query<{ token: string }>(
    "SELECT token_hash AS token FROM auth.one_time_tokens WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT 1",
    [userId],
  );
  return tokens.rows[0]?.token || "";
}
