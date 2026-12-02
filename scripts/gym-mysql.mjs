import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import mariadb from "mariadb";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const TABLES = [
  "profiles",
  "trainers",
  "membership_plans",
  "memberships",
  "gym_settings",
  "gym_theme",
  "announcements",
  "trainer_availability",
  "trainer_weekly_hours",
  "foods",
  "food_logs",
  "trainer_blocked_slots",
  "appointments",
  "payments",
  "maya_checkouts",
  "refunds",
  "refund_requests",
  "cancellation_requests",
  "pending_signups",
  "site_settings",
  "user_status_changes",
  "role_changes",
  "trainer_certificates",
  "front_desk_devices",
  "attendance",
  "messages",
  "attendance_deletions",
  "site_images",
];

export const FOREIGN_KEYS = [
  ["profiles", "chosen_trainer_id", "trainers", "id"],
  ["trainers", "profile_id", "profiles", "id"],
  ["memberships", "member_id", "profiles", "id"],
  ["memberships", "plan_id", "membership_plans", "id"],
  ["memberships", "reviewed_by_id", "profiles", "id"],
  ["announcements", "created_by_id", "profiles", "id"],
  ["trainer_availability", "trainer_id", "trainers", "id"],
  ["trainer_weekly_hours", "trainer_id", "trainers", "id"],
  ["food_logs", "member_id", "profiles", "id"],
  ["food_logs", "food_id", "foods", "id"],
  ["trainer_blocked_slots", "trainer_id", "trainers", "id"],
  ["appointments", "member_id", "profiles", "id"],
  ["appointments", "trainer_id", "trainers", "id"],
  ["payments", "appointment_id", "appointments", "id"],
  ["payments", "member_id", "profiles", "id"],
  ["maya_checkouts", "member_id", "profiles", "id"],
  ["maya_checkouts", "membership_id", "memberships", "id"],
  ["maya_checkouts", "payment_id", "payments", "id"],
  ["refunds", "payment_id", "payments", "id"],
  ["refunds", "membership_id", "memberships", "id"],
  ["refund_requests", "member_id", "profiles", "id"],
  ["refund_requests", "membership_id", "memberships", "id"],
  ["refund_requests", "reviewed_by_id", "profiles", "id"],
  ["cancellation_requests", "appointment_id", "appointments", "id"],
  ["cancellation_requests", "member_id", "profiles", "id"],
  ["cancellation_requests", "reviewed_by_id", "profiles", "id"],
  ["user_status_changes", "user_id", "profiles", "id"],
  ["user_status_changes", "changed_by_id", "profiles", "id"],
  ["role_changes", "user_id", "profiles", "id"],
  ["role_changes", "changed_by_id", "profiles", "id"],
  ["trainer_certificates", "trainer_id", "trainers", "id"],
  ["trainer_certificates", "reviewed_by_id", "profiles", "id"],
  ["attendance", "member_id", "profiles", "id"],
  ["attendance", "scanned_by_id", "profiles", "id"],
  ["attendance", "kiosk_device_id", "front_desk_devices", "id"],
  ["attendance", "membership_id", "memberships", "id"],
  ["front_desk_devices", "created_by_id", "profiles", "id"],
  ["messages", "sender_id", "profiles", "id"],
  ["messages", "recipient_id", "profiles", "id"],
  ["attendance_deletions", "deleted_by_id", "profiles", "id"],
];

const ID_TABLES = ["appointments", "payments", "memberships"];
const DATE_TYPES = new Set(["date"]);
const TIME_TYPES = new Set(["timestamp without time zone", "timestamp with time zone"]);

pg.types.setTypeParser(1082, (value) => value);
pg.types.setTypeParser(1114, (value) => value);
pg.types.setTypeParser(1184, (value) => value);

export function loadEnv() {
  const file = path.join(root, ".env");
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function redact(value) {
  return String(value ?? "").replace(/(?:postgres(?:ql)?|mysql|mariadb):\/\/\S+/gi, "database://redacted");
}

export function quoteIdent(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error("Unexpected identifier");
  return `\`${name}\``;
}

export function postgresUrl() {
  return process.env.DIRECT_URL?.trim() || process.env.SUPABASE_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim() || "";
}

export function mysqlUrl() {
  const explicit = process.env.MYSQL_DATABASE_URL?.trim() || "";
  if (explicit) return explicit;
  const host = process.env.DB_HOST?.trim() || "";
  const user = process.env.DB_USER?.trim() || "";
  const database = process.env.DB_NAME?.trim() || "";
  const port = process.env.DB_PORT?.trim() || "3306";
  const password = process.env.DB_PASSWORD ?? "";
  if (!host || !user || !database) return "";
  return `mysql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`;
}

export function assertGoDaddyMysql() {
  const url = mysqlUrl();
  if (!url) throw new Error("MYSQL_DATABASE_URL is not set");
  try {
    const parsed = new URL(url);
    if (!parsed.hostname || !parsed.pathname || parsed.pathname === "/") throw new Error("incomplete");
  } catch {
    throw new Error("MYSQL_DATABASE_URL could not be read");
  }
}

export function publicHost(url, fallbackPort) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || fallbackPort}`;
  } catch {
    return "unparsed";
  }
}

export function migrationStatements() {
  const file = path.join(root, "prisma", "migrations", "20261202180000_mysql_init", "migration.sql");
  const sql = fs.readFileSync(file, "utf8");
  return sql
    .split(/;\s*\r?\n/)
    .map((part) =>
      part
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n")
        .trim(),
    )
    .filter(Boolean);
}

export function mysqlTimestamp(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 23).replace("T", " ");
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:Z|([+-])(\d{2})(?::?(\d{2}))?)?$/.exec(String(value).trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59 || day < 1) return null;
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  const fraction = match[7] || "";
  let millis = Number((fraction + "000").slice(0, 3));
  if (fraction.length > 3 && fraction[3] >= "5") millis += 1;
  let utc = Date.UTC(year, month - 1, day, hour, minute, second, millis);
  if (match[8]) {
    const offset = (Number(match[9]) * 60 + Number(match[10] || 0)) * 60 * 1000;
    utc -= match[8] === "-" ? -offset : offset;
  }
  if (!Number.isFinite(utc)) return null;
  return new Date(utc).toISOString().slice(0, 23).replace("T", " ");
}

function validCalendarDay(year, month, day) {
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function calendarDate(value) {
  if (value == null || value === "") return null;
  let year;
  let month;
  let day;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    // MariaDB builds a DATE with local calendar parts. UTC conversion changes the day.
    year = value.getFullYear();
    month = value.getMonth() + 1;
    day = value.getDate();
  } else {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[ T])/.exec(String(value).trim());
    if (!match) return null;
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  }
  if (!validCalendarDay(year, month, day)) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function cellValue(value, dataType) {
  if (value == null) return null;
  if (DATE_TYPES.has(dataType)) return calendarDate(value) ?? String(value);
  if (TIME_TYPES.has(dataType) || value instanceof Date) {
    return mysqlTimestamp(value) ?? String(value);
  }
  if (dataType === "ARRAY" || Array.isArray(value)) return JSON.stringify(value);
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "object" && !Buffer.isBuffer(value)) return JSON.stringify(value);
  return value;
}

export function idDigest(ids) {
  const hash = createHash("sha256");
  for (const id of [...ids].map(String).sort()) {
    hash.update(id);
    hash.update("\n");
  }
  return hash.digest("hex");
}

function sslFor(url) {
  return /supabase\.(com|co)\b/i.test(url) ? { rejectUnauthorized: false } : undefined;
}

function bridgeStream() {
  const bridgeUrl = process.env.PG_BRIDGE_URL?.trim() || "";
  const secret = process.env.BRIDGE_SECRET?.trim() || "";
  if (!bridgeUrl || !secret) return undefined;
  const require = createRequire(import.meta.url);
  const candidates = [
    path.join(root, "apps", "api", "dist", "pg-bridge-stream.js"),
    path.join(root, "dist", "pg-bridge-stream.js"),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const loaded = require(file);
    const factory = loaded.pgBridgeStream;
    if (typeof factory === "function") return factory(bridgeUrl, secret);
  }
  throw new Error("Database bridge is set, but the bridge client was not built");
}

async function withSupabase(work) {
  const connectionString = postgresUrl();
  if (!connectionString) throw new Error("SUPABASE_DATABASE_URL is not set");
  const stream = bridgeStream();
  const client = new pg.Client({
    connectionString,
    ssl: sslFor(connectionString),
    stream,
    statement_timeout: 120000,
    query_timeout: 120000,
  });
  client.on("error", () => {
    // The connection attempt reports this failure.
  });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await work(client);
    await client.query("ROLLBACK");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The read-only transaction is already closed.
    }
    throw error;
  } finally {
    await client.end();
  }
}

async function readPublicTables(client) {
  const snapshot = {};
  for (const table of TABLES) {
    const meta = await client.query(
      `SELECT column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position`,
      [table],
    );
    if (!meta.rows.length) throw new Error(`Supabase is missing public.${table}`);
    const columns = meta.rows.map((row) => ({
      name: row.column_name,
      dataType: row.data_type,
    }));
    const selected = await client.query(`SELECT * FROM public.${quoteIdent(table).replaceAll("`", '"')}`);
    snapshot[table] = {
      columns,
      rows: selected.rows.map((row) => {
        const copy = {};
        for (const column of columns) copy[column.name] = cellValue(row[column.name], column.dataType);
        return copy;
      }),
    };
  }
  return snapshot;
}

export async function readSupabase() {
  return withSupabase(readPublicTables);
}

async function optionalAuthCount(client, table) {
  if (!/^[a-z_]+$/.test(table)) throw new Error("Unexpected identifier");
  try {
    const result = await client.query(`SELECT COUNT(*)::int AS n FROM auth.${table}`);
    return { table, count: Number(result.rows[0].n), present: true };
  } catch (error) {
    if (error && error.code === "42P01") return { table, count: null, present: false };
    throw error;
  }
}

export async function readSupabaseComplete() {
  return withSupabase(async (client) => {
    const snapshot = await readPublicTables(client);
    const userColumns = await client.query(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'auth' AND table_name = 'users'`,
    );
    const userColumnNames = new Set(userColumns.rows.map((row) => String(row.column_name)));
    const requiredUserColumns = [
      "id",
      "email",
      "encrypted_password",
      "email_confirmed_at",
      "email_change",
      "banned_until",
      "deleted_at",
      "created_at",
      "updated_at",
      "is_sso_user",
    ];
    const missingUserColumns = requiredUserColumns.filter((column) => !userColumnNames.has(column));
    if (missingUserColumns.length) {
      throw new Error(`Supabase auth.users is missing ${missingUserColumns.join(", ")}`);
    }
    const users = await client.query(
      `SELECT id::text AS id,
              email,
              encrypted_password,
              email_confirmed_at,
              email_change,
              banned_until,
              deleted_at,
              created_at,
              updated_at,
              is_sso_user
       FROM auth.users`,
    );
    const objects = await client.query(
      `SELECT id::text AS id, bucket_id, name, metadata, created_at, updated_at
       FROM storage.objects`,
    );
    const buckets = await client.query(
      `SELECT bucket_id, COUNT(*)::int AS n
       FROM storage.objects
       GROUP BY bucket_id
       ORDER BY bucket_id`,
    );
    return {
      snapshot,
      users: users.rows.map((row) => ({
        id: String(row.id),
        email: row.email,
        passwordHash: row.encrypted_password == null ? null : String(row.encrypted_password),
        emailConfirmedAt: row.email_confirmed_at,
        emailChange: row.email_change,
        bannedUntil: row.banned_until,
        deletedAt: row.deleted_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        isSsoUser: row.is_sso_user === true,
      })),
      objects: objects.rows.map((row) => ({
        id: String(row.id),
        bucket: row.bucket_id == null ? "" : String(row.bucket_id),
        name: row.name == null ? "" : String(row.name),
        metadata: row.metadata && typeof row.metadata === "object" ? row.metadata : {},
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
      buckets: buckets.rows.map((row) => ({
        bucket: row.bucket_id == null ? "" : String(row.bucket_id),
        count: Number(row.n),
      })),
      sessions: await optionalAuthCount(client, "sessions"),
      refreshTokens: await optionalAuthCount(client, "refresh_tokens"),
    };
  });
}

export function writeLocalBackup(snapshot) {
  const dir = path.join(path.dirname(root), "fi-backups");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(dir, `gym-snapshot-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(snapshot));
  return { file, bytes: fs.statSync(file).size };
}

export function dumpSupabase() {
  const connectionString = postgresUrl();
  const dir = path.join(path.dirname(root), "fi-backups");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const file = path.join(dir, `supabase-${stamp}.dump`);
  const result = spawnSync(
    "pg_dump",
    ["--format=custom", "--no-owner", "--no-privileges", "--file", file, "--dbname", connectionString],
    { encoding: "utf8" },
  );
  if (result.error && result.error.code === "ENOENT") {
    return { ok: false, reason: "pg_dump is not installed" };
  }
  if (result.status !== 0) {
    return { ok: false, reason: redact(result.stderr || result.stdout || "pg_dump failed") };
  }
  return { ok: true, file, bytes: fs.statSync(file).size };
}

function mysqlConfig(url, ssl) {
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!parsed.hostname || !database) throw new Error("MYSQL_DATABASE_URL is incomplete");
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 3306),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
    connectTimeout: 20000,
    timezone: "+00:00",
    multipleStatements: true,
    ssl,
  };
}

async function openMysql(url, ssl) {
  const conn = await mariadb.createConnection(mysqlConfig(url, ssl));
  await conn.query("SELECT 1 AS ok");
  await conn.query("SET SESSION sql_mode = 'STRICT_TRANS_TABLES'");
  await conn.query("SET time_zone = '+00:00'");
  return conn;
}

export async function connectMysql() {
  const url = mysqlUrl();
  if (!url) throw new Error("MYSQL_DATABASE_URL is not set");
  const local = /^(127\.0\.0\.1|localhost)$/i.test(new URL(url).hostname);
  const attempts = local ? [undefined] : [{ rejectUnauthorized: false }, undefined];
  let last = null;
  for (const ssl of attempts) {
    try {
      return await openMysql(url, ssl);
    } catch (error) {
      last = error;
    }
  }
  throw last;
}

export async function connectMysqlMode(mode) {
  const url = mysqlUrl();
  if (!url) throw new Error("MYSQL_DATABASE_URL is not set");
  if (mode !== "verify" && mode !== "off") throw new Error("MYSQL_SSL must be verify or off");
  return openMysql(url, mode === "verify" ? { rejectUnauthorized: true } : undefined);
}

async function tableSet(conn) {
  const rows = await conn.query(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()",
  );
  return new Set(rows.map((row) => String(row.name || row.NAME || row.table_name || "").toLowerCase()));
}

export async function ensureMysqlSchema(conn) {
  const present = await tableSet(conn);
  const missing = TABLES.filter((table) => !present.has(table));
  if (!missing.length) return "present";
  if (missing.length !== TABLES.length) {
    throw new Error(`MySQL schema is partial. Missing ${missing.join(", ")}`);
  }
  for (const statement of migrationStatements()) {
    await conn.query(statement);
  }
  return "created";
}

const SEED_TABLES = ["gym_settings", "gym_theme", "site_settings"];

export function cutoverAuthorized() {
  return process.env.GYM_MYSQL_CUTOVER === "production";
}

async function insertBatch(conn, table, columns, rows) {
  if (!rows.length) return;
  const quoted = columns.map(quoteIdent);
  const tuple = `(${columns.map(() => "?").join(", ")})`;
  const values = [];
  const tuples = [];
  for (const row of rows) {
    tuples.push(tuple);
    for (const column of columns) values.push(row[column]);
  }
  await conn.query(
    `INSERT INTO ${quoteIdent(table)} (${quoted.join(", ")}) VALUES ${tuples.join(", ")}`,
    values,
  );
}

export async function ensureCutoverTable(conn) {
  await conn.query(
    "CREATE TABLE IF NOT EXISTS gym_cutover (id VARCHAR(32) NOT NULL, finished_at DATETIME(3) NOT NULL, PRIMARY KEY (id))",
  );
}

export async function destinationState(conn) {
  const present = await tableSet(conn);
  if (present.has("gym_cutover")) {
    const done = await conn.query("SELECT id FROM gym_cutover WHERE id = 'done'");
    if (done.length) return "completed";
  }
  const missing = TABLES.filter((table) => !present.has(table));
  if (missing.length === TABLES.length) return "absent";
  if (missing.length) return "partial";
  for (const table of TABLES) {
    if (SEED_TABLES.includes(table)) {
      const rows = await conn.query(`SELECT id FROM ${quoteIdent(table)}`);
      if (rows.length > 1) return "occupied";
      if (rows.length === 1 && String(rows[0].id) !== "default") return "occupied";
      continue;
    }
    if ((await countOf(conn, table)) > 0) return "occupied";
  }
  return "empty";
}

export async function insertGymRows(conn, snapshot) {
  for (const table of TABLES) {
    const source = snapshot[table];
    if (!source?.columns?.length) throw new Error(`Snapshot is missing ${table}`);
    const columns = source.columns.map((column) => column.name);
    const rows = source.rows.map((row) => {
      if (table !== "profiles") return row;
      return { ...row, chosen_trainer_id: null };
    });
    for (let index = 0; index < rows.length; index += 20) {
      await insertBatch(conn, table, columns, rows.slice(index, index + 20));
    }
  }
  for (const row of snapshot.profiles.rows) {
    if (!row.chosen_trainer_id) continue;
    await conn.query("UPDATE profiles SET chosen_trainer_id = ? WHERE id = ?", [
      row.chosen_trainer_id,
      row.id,
    ]);
  }
}

export async function copySnapshot(conn, snapshot) {
  await conn.beginTransaction();
  try {
    await conn.query("DELETE FROM gym_settings WHERE id = 'default'");
    await conn.query("DELETE FROM gym_theme WHERE id = 'default'");
    await conn.query("DELETE FROM site_settings WHERE id = 'default'");
    await insertGymRows(conn, snapshot);
    const report = await compareDatabases(conn, snapshot);
    if (!report.ok) {
      await conn.rollback();
      return report;
    }
    await conn.query("INSERT INTO gym_cutover (id, finished_at) VALUES ('done', UTC_TIMESTAMP(3))");
    await conn.commit();
    return report;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // The transaction is already closed.
    }
    throw error;
  }
}

async function countOf(conn, table) {
  const rows = await conn.query(`SELECT COUNT(*) AS n FROM ${quoteIdent(table)}`);
  return Number(rows[0].n);
}

async function idsOf(conn, table) {
  const rows = await conn.query(`SELECT id FROM ${quoteIdent(table)}`);
  return rows.map((row) => String(row.id));
}

async function orphanCount(conn, child, column, parent, parentColumn) {
  const sql = `SELECT COUNT(*) AS n FROM ${quoteIdent(child)} child LEFT JOIN ${quoteIdent(parent)} parent ON child.${quoteIdent(column)} = parent.${quoteIdent(parentColumn)} WHERE child.${quoteIdent(column)} IS NOT NULL AND parent.${quoteIdent(parentColumn)} IS NULL`;
  const rows = await conn.query(sql);
  return Number(rows[0].n);
}

function attendancePair(memberId, localDate) {
  return `${memberId}|${calendarDate(localDate) ?? String(localDate)}`;
}

async function attendancePairs(conn) {
  const rows = await conn.query(
    "SELECT member_id AS memberId, local_date AS localDate FROM attendance",
  );
  return rows.map((row) => attendancePair(row.memberId, row.localDate));
}

export async function compareDatabases(conn, snapshot) {
  const problems = [];
  const counts = [];
  for (const table of TABLES) {
    const source = snapshot[table].rows.length;
    const dest = await countOf(conn, table);
    counts.push({ table, source, dest });
    if (source !== dest) problems.push(`${table} count is ${dest} on MySQL and ${source} on Supabase`);
  }
  for (const [child, column, parent, parentColumn] of FOREIGN_KEYS) {
    const orphans = await orphanCount(conn, child, column, parent, parentColumn);
    if (orphans) problems.push(`${child}.${column} has ${orphans} missing ${parent} rows`);
  }
  for (const table of ID_TABLES) {
    const sourceIds = snapshot[table].rows.map((row) => String(row.id));
    const destIds = await idsOf(conn, table);
    if (idDigest(sourceIds) !== idDigest(destIds)) {
      problems.push(`${table} ids differ`);
    }
  }
  const sourcePairs = snapshot.attendance.rows.map((row) => attendancePair(row.member_id, row.local_date));
  const destPairs = await attendancePairs(conn);
  const sourceUnique = new Set(sourcePairs);
  const destUnique = new Set(destPairs);
  if (sourcePairs.length !== sourceUnique.size) problems.push("Supabase attendance has more than one row for a member on a Manila date");
  if (destPairs.length !== destUnique.size) problems.push("MySQL attendance has more than one row for a member on a Manila date");
  if (idDigest(sourcePairs) !== idDigest(destPairs)) problems.push("attendance member and date pairs differ");
  return { ok: problems.length === 0, problems, counts };
}

export function selfTest() {
  const statements = migrationStatements();
  if (!statements.some((statement) => statement.startsWith("CREATE TABLE `profiles`"))) {
    throw new Error("schema statements did not include profiles");
  }
  if (!statements.some((statement) => statement.startsWith("INSERT INTO `gym_settings`"))) {
    throw new Error("schema statements did not include gym settings");
  }
  if (cellValue(["a", "b"], "ARRAY") !== '["a","b"]') throw new Error("array conversion failed");
  if (cellValue("2026-12-02", "date") !== "2026-12-02") throw new Error("date conversion failed");
  const attendanceDate = new Date(2026, 10, 19);
  if (calendarDate("2026-11-19") !== "2026-11-19") throw new Error("PostgreSQL attendance date was changed");
  if (calendarDate(attendanceDate) !== "2026-11-19") throw new Error("MySQL attendance date was changed");
  if (calendarDate("2026-11-19 00:00:00+00") !== "2026-11-19") throw new Error("attendance date offset changed the day");
  if (calendarDate("2026-02-31") !== null) throw new Error("invalid attendance date was accepted");
  if (cellValue(attendanceDate, "date") !== "2026-11-19") throw new Error("date value was not stored as a calendar date");
  if (String(attendanceDate).slice(0, 10) === "2026-11-19") throw new Error("old date text unexpectedly matched");
  const sourcePairs = ["member-a|2026-11-19", "member-b|2026-11-19"];
  const destinationPairs = [attendancePair("member-a", attendanceDate), attendancePair("member-b", new Date(2026, 10, 19))];
  if (idDigest(sourcePairs) !== idDigest(destinationPairs)) throw new Error("attendance member and date pairs differ");
  const oldDestinationPairs = sourcePairs.map((pair) => `${pair.slice(0, "member-a".length)}|${String(attendanceDate).slice(0, 10)}`);
  if (idDigest(sourcePairs) === idDigest(oldDestinationPairs)) throw new Error("old attendance comparison should differ");
  if (!redact("mysql://user:secret@host/db").includes("database://redacted")) throw new Error("redaction failed");
  let rejected = false;
  try {
    quoteIdent("bad-name");
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("identifier check failed");
  if (TABLES.length !== 28) throw new Error("expected 28 tables");
}
