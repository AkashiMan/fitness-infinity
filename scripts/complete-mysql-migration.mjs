// Complete Fitness Infinity test migration from Supabase to a confirmed MySQL database.
// Reads Supabase. Writes only the confirmed MySQL target. Does not mark production cutover.
//
// This file does not connect unless it is started with --execute.
// --self-test checks the local safety rules and does not connect.

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  FOREIGN_KEYS,
  TABLES,
  cellValue,
  compareDatabases,
  selfTest as gymSelfTest,
  mysqlTimestamp,
  connectMysqlMode,
  idDigest,
  insertGymRows,
  loadEnv,
  mysqlUrl,
  publicHost,
  readSupabaseComplete,
  redact,
  writeLocalBackup,
} from "./gym-mysql.mjs";

const REPLACE_CONFIRMATION = "replace-confirmed-test-database";
const LOCAL_DATABASES = new Set(["fitness_infinity_test", "fitness_infinity_migrate_empty"]);
const APPLICATION_BUCKETS = ["profile-images", "site-images", "training-payment-qr", "trainer-certificates"];
const FILE_REFERENCES = [
  { table: "profiles", column: "avatar_path", bucket: "profile-images" },
  { table: "trainers", column: "payment_qr_path", bucket: "training-payment-qr" },
  { table: "gym_settings", column: "qr_storage_path", bucket: "training-payment-qr" },
  { table: "gym_settings", column: "membership_qr_path", bucket: "training-payment-qr" },
  { table: "memberships", column: "proof_storage_path", bucket: "training-payment-qr" },
  { table: "payments", column: "proof_storage_path", bucket: "training-payment-qr" },
  { table: "trainer_certificates", column: "file_storage_path", bucket: "trainer-certificates" },
  { table: "site_images", column: "storage_path", bucket: "site-images" },
];
const MIGRATIONS = [
  "20261202180000_mysql_init",
  "20261202193000_login_and_files",
  "20261202200000_email_change_confirmation",
  "20261202210000_login_without_profile",
];
const CLEAR_TABLES = [
  "refresh_tokens",
  "stored_files",
  "login_accounts",
  "attendance_deletions",
  "messages",
  "attendance",
  "front_desk_devices",
  "trainer_certificates",
  "role_changes",
  "user_status_changes",
  "cancellation_requests",
  "refund_requests",
  "refunds",
  "maya_checkouts",
  "payments",
  "appointments",
  "trainer_blocked_slots",
  "food_logs",
  "foods",
  "trainer_weekly_hours",
  "trainer_availability",
  "announcements",
  "memberships",
  "membership_plans",
  "site_images",
  "pending_signups",
  "site_settings",
  "gym_theme",
  "gym_settings",
  "trainers",
  "profiles",
];
const PACKET_HEADROOM = 64 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function windowsPath(url) {
  const file = url.startsWith("file:") ? new URL(url).pathname : url;
  const normalized = process.platform === "win32" && file.startsWith("/") ? file.slice(1) : file;
  return decodeURIComponent(normalized);
}

function repoRoot() {
  return windowsPath(new URL("..", import.meta.url).href).replace(/[\\/]$/, "");
}

function present(name) {
  return process.env[name] && String(process.env[name]).trim() ? "present" : "missing";
}

function redactText(value) {
  return redact(value).replace(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g, "[bcrypt]");
}

export function mysqlIdentity(url) {
  const parsed = new URL(url);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (parsed.protocol !== "mysql:" || !parsed.hostname || !database) {
    throw new Error("MySQL connection could not be read");
  }
  return { host: parsed.hostname, port: parsed.port || "3306", database };
}

export function replacementProblems(identity, expectedDatabase, flag) {
  const problems = [];
  const expected = String(expectedDatabase || "").trim();
  if (!expected) problems.push("MYSQL_TARGET_DATABASE is not set");
  if (String(flag || "").trim() !== REPLACE_CONFIRMATION) {
    problems.push("MYSQL_REPLACE_TEST_DATA is not the required confirmation");
  }
  if (expected && identity.database !== expected) {
    problems.push(`Connection database ${identity.database} does not match MYSQL_TARGET_DATABASE ${expected}`);
  }
  if (/^(127\.0\.0\.1|localhost|::1)$/i.test(identity.host)) problems.push("Refusing a local database host");
  if (LOCAL_DATABASES.has(identity.database)) problems.push(`Refusing local database ${identity.database}`);
  return problems;
}

export function bcryptHashCompatible(hash) {
  return typeof hash === "string" && /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash);
}

export function storagePathFromValue(value, bucket) {
  if (value == null) return { path: null };
  const text = String(value).trim();
  if (!text) return { path: null };
  if (text.startsWith("/api/files")) return { error: "path is already an API file URL" };
  if (text.startsWith("http://") || text.startsWith("https://")) {
    let parsed;
    try {
      parsed = new URL(text);
    } catch {
      return { error: "path URL could not be read" };
    }
    const expected = (process.env.SUPABASE_URL || "").trim();
    let expectedHost = "";
    try {
      expectedHost = expected ? new URL(expected).hostname : "";
    } catch {
      return { error: "SUPABASE_URL could not be read" };
    }
    if (!expectedHost || parsed.hostname !== expectedHost) return { error: "path URL is not on the Supabase host" };
    const markers = [`/storage/v1/object/public/${bucket}/`, `/storage/v1/object/${bucket}/`];
    const marker = markers.find((item) => parsed.pathname.startsWith(item));
    if (!marker) return { error: "path URL is not an object in the expected bucket" };
    try {
      return { path: decodeURIComponent(parsed.pathname.slice(marker.length)) };
    } catch {
      return { error: "path URL could not be decoded" };
    }
  }
  if (text.includes("..") || text.includes("\\") || text.startsWith("/")) {
    return { error: "path cannot be served by the file API" };
  }
  return { path: text };
}

function mysqlDateTime(value) {
  if (value == null || value === "") return { value: null };
  const formatted = cellValue(value, "timestamp with time zone");
  if (typeof formatted !== "string" || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(formatted)) {
    return { error: true };
  }
  return { value: formatted };
}

function futureTimestamp(value) {
  if (value == null || value === "") return false;
  const formatted = mysqlTimestamp(value);
  if (!formatted) return false;
  return new Date(`${formatted.replace(" ", "T")}Z`).getTime() > Date.now();
}

function sameEmail(left, right) {
  return String(left || "").trim().toLowerCase() === String(right || "").trim().toLowerCase();
}

function rowIdentity(table, row) {
  if (row.id != null && row.id !== "") return String(row.id);
  if (table === "pending_signups" && row.email != null) return String(row.email);
  return "";
}

export function validateAccounts(snapshot, users) {
  const problems = [];
  const notices = [];
  const profiles = snapshot.profiles?.rows || [];
  const profileById = new Map(profiles.map((row) => [String(row.id), row]));
  const seenProfiles = new Map();
  for (const row of profiles) {
    const key = String(row.email || "").trim().toLowerCase();
    if (!key) problems.push(`Profile ${row.id} has no email`);
    else if (seenProfiles.has(key)) problems.push(`Profiles ${seenProfiles.get(key)} and ${row.id} use the same email`);
    else seenProfiles.set(key, String(row.id));
  }
  const seenUsers = new Map();
  const accounts = [];
  for (const user of users) {
    const id = String(user.id || "");
    if (!UUID.test(id)) problems.push("An auth user has an id that is not a UUID");
    const profile = profileById.get(id);
    if (!profile) notices.push(`Auth user ${id} has no profile. The password hash is preserved and sign-in stays closed.`);
    const email = String(user.email || "").trim();
    if (!email || email.length > 191) problems.push(`Auth user ${id} has an email that does not fit login_accounts`);
    else if (profile && !sameEmail(email, profile.email)) {
      problems.push(`Auth user ${id} email does not match the profile email`);
    } else if (profile && email !== String(profile.email || "").trim()) {
      notices.push(`Auth user ${id} email differs from the profile email only by case. The auth email is kept.`);
    }
    const emailKey = email.toLowerCase();
    if (emailKey && seenUsers.has(emailKey)) problems.push(`Auth users ${seenUsers.get(emailKey)} and ${id} use the same email`);
    else if (emailKey) seenUsers.set(emailKey, id);
    if (!bcryptHashCompatible(user.passwordHash)) problems.push(`Auth user ${id} does not have a compatible bcrypt password hash`);
    if (user.deletedAt) problems.push(`Auth user ${id} is deleted in Supabase`);
    if (futureTimestamp(user.bannedUntil)) problems.push(`Auth user ${id} is banned in Supabase and login_accounts cannot store that ban`);
    if (String(user.emailChange || "").trim()) {
      problems.push(`Auth user ${id} has a pending email change. The current email was not replaced.`);
    }
    if (user.isSsoUser) problems.push(`Auth user ${id} uses an external sign-in that login_accounts cannot preserve`);
    const confirmed = mysqlDateTime(user.emailConfirmedAt);
    const created = mysqlDateTime(user.createdAt);
    const updated = mysqlDateTime(user.updatedAt);
    if (confirmed.error || created.error || updated.error) problems.push(`Auth user ${id} has a timestamp that does not fit MySQL`);
    if (email && bcryptHashCompatible(user.passwordHash) && !confirmed.error && !created.error && !updated.error) {
      accounts.push({
        id,
        email,
        passwordHash: user.passwordHash,
        emailConfirmedAt: confirmed.value,
        createdAt: created.value,
        updatedAt: updated.value,
        hasProfile: Boolean(profile),
      });
    }
  }
  const userIds = new Set(users.map((user) => String(user.id)));
  for (const row of profiles) {
    if (!userIds.has(String(row.id))) problems.push(`Profile ${row.id} has no auth user`);
  }
  return { problems, notices, accounts };
}

export function collectFileReferences(snapshot) {
  const problems = [];
  const references = [];
  for (const source of FILE_REFERENCES) {
    const rows = snapshot[source.table]?.rows || [];
    for (const row of rows) {
      const parsed = storagePathFromValue(row[source.column], source.bucket);
      if (parsed.error) {
        problems.push(`${source.table}.${source.column} for ${rowIdentity(source.table, row) || "unknown row"} ${parsed.error}`);
        continue;
      }
      if (!parsed.path) continue;
      if (parsed.path.length > 512) {
        problems.push(`${source.table}.${source.column} for ${rowIdentity(source.table, row)} exceeds 512 characters`);
        continue;
      }
      references.push({ ...source, rowId: rowIdentity(source.table, row), path: parsed.path });
    }
  }
  return { problems, references };
}

function objectKey(bucket, objectPath) {
  return `${bucket}\n${objectPath}`;
}

function metadataSize(metadata) {
  const value = metadata?.size;
  if (value == null || value === "") return null;
  const size = Number(value);
  return Number.isInteger(size) && size >= 0 ? size : null;
}

function metadataType(metadata) {
  const value = metadata?.mimetype || metadata?.contentType || "";
  const type = String(value).split(";")[0].trim();
  return type || "";
}

function validateFiles(source, downloads) {
  const problems = [];
  const notices = [];
  const known = new Set(APPLICATION_BUCKETS);
  for (const bucket of source.buckets) {
    if (!known.has(bucket.bucket)) {
      problems.push(`Storage bucket ${bucket.bucket || "unknown"} has ${bucket.count} objects outside the application buckets`);
    }
  }
  const objects = new Map();
  for (const object of source.objects) {
    if (!known.has(object.bucket)) continue;
    if (!object.name || object.name.includes("..") || object.name.includes("\\") || object.name.startsWith("/")) {
      problems.push(`Storage object ${object.bucket} has a path the file API cannot serve`);
      continue;
    }
    const key = objectKey(object.bucket, object.name);
    if (objects.has(key)) problems.push(`Storage object ${object.bucket}/${object.name} is duplicated`);
    objects.set(key, object);
  }
  const referenced = new Set();
  for (const reference of source.references) {
    const key = objectKey(reference.bucket, reference.path);
    referenced.add(key);
    if (!objects.has(key)) {
      problems.push(`Referenced file ${reference.bucket}/${reference.path} from ${reference.table}.${reference.column} is missing`);
    }
  }
  const files = [];
  for (const [key, object] of objects) {
    const downloaded = downloads.get(key);
    if (!downloaded) {
      problems.push(`Storage object ${object.bucket}/${object.name} was not downloaded`);
      continue;
    }
    if (!downloaded.bytes.length) problems.push(`Storage object ${object.bucket}/${object.name} is empty`);
    const expectedSize = metadataSize(object.metadata);
    if (expectedSize == null) notices.push(`Storage object ${object.bucket}/${object.name} has no metadata size. The downloaded byte length will be verified.`);
    else if (expectedSize !== downloaded.bytes.length) {
      problems.push(`Storage object ${object.bucket}/${object.name} is ${downloaded.bytes.length} bytes and metadata says ${expectedSize}`);
    }
    const contentType = metadataType(object.metadata) || downloaded.contentType;
    if (!contentType || contentType.length > 128) {
      problems.push(`Storage object ${object.bucket}/${object.name} has no usable content type`);
    }
    if (!UUID.test(object.id)) problems.push(`Storage object ${object.bucket}/${object.name} has an id that is not a UUID`);
    const created = mysqlDateTime(object.createdAt);
    const updated = mysqlDateTime(object.updatedAt);
    if (created.error || updated.error) problems.push(`Storage object ${object.bucket}/${object.name} has a timestamp that does not fit MySQL`);
    if (contentType && contentType.length <= 128 && UUID.test(object.id) && !created.error && !updated.error && downloaded.bytes.length) {
      files.push({
        id: object.id,
        bucket: object.bucket,
        path: object.name,
        contentType,
        bytes: downloaded.bytes,
        sha256: downloaded.sha256,
        createdAt: created.value,
        updatedAt: updated.value,
        referenced: referenced.has(key),
      });
    }
  }
  return { problems, notices, files };
}

async function downloadObjects(objects) {
  const base = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const secret = String(process.env.SUPABASE_SECRET_KEY || "").trim();
  const downloads = new Map();
  const problems = [];
  let unauthorized = 0;
  for (const object of objects) {
    if (!APPLICATION_BUCKETS.includes(object.bucket)) continue;
    if (!object.name || object.name.includes("..") || object.name.includes("\\") || object.name.startsWith("/")) {
      problems.push(`Storage object ${object.bucket || "unknown"} was not downloaded because its path cannot be served`);
      continue;
    }
    const encodedPath = object.name.split("/").map((part) => encodeURIComponent(part)).join("/");
    const url = `${base}/storage/v1/object/${encodeURIComponent(object.bucket)}/${encodedPath}`;
    let response;
    try {
      response = await fetch(url, {
        headers: { authorization: `Bearer ${secret}`, apikey: secret },
        redirect: "manual",
      });
    } catch {
      problems.push(`Storage download failed for ${object.bucket}/${object.name}`);
      continue;
    }
    if (response.status === 401 || response.status === 403) {
      unauthorized += 1;
      problems.push(`Storage download was rejected for ${object.bucket}/${object.name} with status ${response.status}`);
      continue;
    }
    if (response.status >= 300 && response.status < 400) {
      problems.push(`Storage redirect for ${object.bucket}/${object.name} was not followed`);
      continue;
    }
    if (!response.ok) {
      problems.push(`Storage download failed for ${object.bucket}/${object.name} with status ${response.status}`);
      continue;
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    const headerType = String(response.headers.get("content-type") || "").split(";")[0].trim();
    downloads.set(objectKey(object.bucket, object.name), {
      bytes,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      contentType: headerType,
    });
  }
  if (unauthorized > 1) {
    problems.unshift("Storage rejected the read credential. No Supabase files were changed.");
  }
  return { downloads, problems };
}

function field(row, names) {
  for (const name of names) {
    if (row[name] != null) return row[name];
    const match = Object.keys(row).find((key) => key.toLowerCase() === name.toLowerCase());
    if (match && row[match] != null) return row[match];
  }
  return null;
}

async function columnNames(conn, table) {
  const rows = await conn.query(
    "SELECT column_name AS name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? ORDER BY ordinal_position",
    [table],
  );
  return rows.map((row) => String(field(row, ["name"]) || "").toLowerCase()).filter(Boolean);
}

async function tableNames(conn) {
  const rows = await conn.query(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()",
  );
  return rows.map((row) => String(field(row, ["name"]) || "").toLowerCase()).filter(Boolean);
}

function applyMigrations() {
  const prismaCli = path.join(repoRoot(), "node_modules", "prisma", "build", "index.js");
  if (!fs.existsSync(prismaCli)) throw new Error("Prisma CLI is not installed");
  const env = { ...process.env, MYSQL_DATABASE_URL: mysqlUrl() };
  delete env.DATABASE_URL;
  delete env.DIRECT_URL;
  delete env.SUPABASE_DATABASE_URL;
  const result = spawnSync(process.execPath, [prismaCli, "migrate", "deploy", "--schema", "prisma/schema.prisma"], {
    cwd: repoRoot(),
    env,
    encoding: "utf8",
  });
  const output = redactText(`${result.stdout || ""}\n${result.stderr || ""}`).trim();
  if (output) console.log(output);
  if (result.error) throw new Error(redactText(result.error.message));
  if (result.status !== 0) throw new Error("Prisma migrate deploy failed");
}

async function migrationNames(conn) {
  const rows = await conn.query(
    "SELECT migration_name AS name, finished_at AS finishedAt, rolled_back_at AS rolledBackAt FROM _prisma_migrations",
  );
  return rows.map((row) => ({
    name: String(field(row, ["name"]) || ""),
    finished: Boolean(field(row, ["finishedAt"])),
    rolledBack: Boolean(field(row, ["rolledBackAt"])),
  }));
}

async function verifyDestination(conn, snapshot, accounts, files) {
  const problems = [];
  const report = await compareDatabases(conn, snapshot);
  problems.push(...report.problems);
  for (const table of TABLES) {
    const sourceKey = table === "pending_signups" ? "email" : "id";
    const rows = await conn.query(`SELECT ${sourceKey === "email" ? "email" : "id"} AS key_value FROM ${"`" + table + "`"}`);
    const dest = rows.map((row) => String(field(row, ["key_value"])));
    const source = snapshot[table].rows.map((row) => String(row[sourceKey]));
    if (idDigest(source) !== idDigest(dest)) problems.push(`${table} primary keys differ`);
  }
  const trainerLinks = await conn.query("SELECT id, chosen_trainer_id AS trainerId FROM profiles");
  const destLinks = trainerLinks.map((row) => `${field(row, ["id"])}|${field(row, ["trainerId"]) || ""}`);
  const sourceLinks = snapshot.profiles.rows.map((row) => `${row.id}|${row.chosen_trainer_id || ""}`);
  if (idDigest(destLinks) !== idDigest(sourceLinks)) problems.push("profile trainer links differ");

  const loginRows = await conn.query(
    "SELECT id, email, password_hash AS passwordHash, DATE_FORMAT(email_confirmed_at, '%Y-%m-%d %H:%i:%s.%f') AS confirmedAt FROM login_accounts",
  );
  if (loginRows.length !== accounts.length) problems.push(`login_accounts count is ${loginRows.length} and Supabase auth users are ${accounts.length}`);
  const loginById = new Map(loginRows.map((row) => [String(field(row, ["id"])), row]));
  for (const account of accounts) {
    const row = loginById.get(account.id);
    if (!row) {
      problems.push(`login account ${account.id} is missing`);
      continue;
    }
    if (String(field(row, ["email"])) !== account.email) problems.push(`login account ${account.id} email differs`);
    if (String(field(row, ["passwordHash"])) !== account.passwordHash) problems.push(`login account ${account.id} password hash differs`);
    const confirmed = field(row, ["confirmedAt"]);
    const actual = confirmed == null ? null : String(confirmed).slice(0, 23);
    if (actual !== account.emailConfirmedAt) problems.push(`login account ${account.id} confirmation time differs`);
  }
  const profileIds = new Set((await conn.query("SELECT id FROM profiles")).map((row) => String(field(row, ["id"]))));
  for (const account of accounts) {
    const hasProfile = profileIds.has(account.id);
    if (account.hasProfile && !hasProfile) problems.push(`login account ${account.id} is missing its profile`);
    if (!account.hasProfile && hasProfile) problems.push(`login account ${account.id} gained a profile that was not in the source`);
  }

  const stored = await conn.query(
    "SELECT id, bucket, path, byte_length AS byteLength, LOWER(sha256) AS sha256, LOWER(SHA2(bytes, 256)) AS actual, LENGTH(bytes) AS actualLength FROM stored_files",
  );
  if (stored.length !== files.length) problems.push(`stored_files count is ${stored.length} and downloaded files are ${files.length}`);
  const storedByKey = new Map(stored.map((row) => [objectKey(String(field(row, ["bucket"])), String(field(row, ["path"]))), row]));
  for (const file of files) {
    const row = storedByKey.get(objectKey(file.bucket, file.path));
    if (!row) {
      problems.push(`stored file ${file.bucket}/${file.path} is missing`);
      continue;
    }
    if (String(field(row, ["id"])) !== file.id) problems.push(`stored file ${file.bucket}/${file.path} id differs`);
    if (Number(field(row, ["byteLength"])) !== file.bytes.length || Number(field(row, ["actualLength"])) !== file.bytes.length) {
      problems.push(`stored file ${file.bucket}/${file.path} byte length differs`);
    }
    const actual = String(field(row, ["actual"]) || "");
    if (String(field(row, ["sha256"])) !== file.sha256 || actual !== file.sha256) {
      problems.push(`stored file ${file.bucket}/${file.path} SHA-256 differs`);
    }
  }
  const cutover = await conn.query(
    "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'gym_cutover'",
  );
  if (cutover.length) {
    const done = await conn.query("SELECT id FROM gym_cutover WHERE id = 'done'");
    if (done.length) problems.push("production cutover marker is present");
  }
  return { ok: problems.length === 0, problems, counts: report.counts };
}

function printStatus() {
  console.log("Complete migration was not started.");
  console.log(`MYSQL_DATABASE_URL: ${present("MYSQL_DATABASE_URL")}`);
  console.log(`DB_HOST: ${present("DB_HOST")}`);
  console.log(`DB_PORT: ${present("DB_PORT")}`);
  console.log(`DB_NAME: ${present("DB_NAME")}`);
  console.log(`DB_USER: ${present("DB_USER")}`);
  console.log(`DB_PASSWORD: ${present("DB_PASSWORD")}`);
  console.log(`MYSQL_TARGET_DATABASE: ${present("MYSQL_TARGET_DATABASE")}`);
  console.log(`MYSQL_REPLACE_TEST_DATA: ${present("MYSQL_REPLACE_TEST_DATA")}`);
  console.log(`MYSQL_SSL: ${present("MYSQL_SSL")}`);
  console.log(`SUPABASE_URL: ${present("SUPABASE_URL")}`);
  console.log(`SUPABASE_SECRET_KEY: ${present("SUPABASE_SECRET_KEY")}`);
  console.log(`Postgres read URL: ${process.env.DIRECT_URL || process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL ? "present" : "missing"}`);
  const url = process.env.PREVIEW_DIAGNOSTIC === "1" ? previewDatabaseUrl() : mysqlUrl();
  if (url) {
    try {
      const identity = mysqlIdentity(url);
      console.log(`MySQL connection names host ${identity.host} port ${identity.port} database ${identity.database}`);
    } catch {
      console.log("MySQL connection could not be read");
    }
  }
}

function previewDatabaseUrl() {
  const host = process.env.DB_HOST?.trim() || "";
  const user = process.env.DB_USER?.trim() || "";
  const database = process.env.DB_NAME?.trim() || "";
  const port = process.env.DB_PORT?.trim() || "3306";
  const password = process.env.DB_PASSWORD ?? "";
  if (!host || !user || !database) return "";
  return `mysql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`;
}

function replacementBlocked(problems) {
  return problems.length > 0;
}

async function copyAndVerify(conn, present, snapshot, accounts, files, verify = verifyDestination) {
  await conn.beginTransaction();
  try {
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    for (const table of CLEAR_TABLES) await conn.query(`DELETE FROM \`${table}\``);
    if (present.has("gym_cutover")) await conn.query("DELETE FROM gym_cutover");
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
    await insertGymRows(conn, snapshot);
    for (const account of accounts) {
      await conn.query(
        `INSERT INTO login_accounts
         (id, email, password_hash, email_confirmed_at, pending_email, email_change_token_hash, email_change_expires_at, session_version, created_at, updated_at)
         VALUES (?, ?, ?, ?, NULL, NULL, NULL, 0, ?, ?)`,
        [account.id, account.email, account.passwordHash, account.emailConfirmedAt, account.createdAt, account.updatedAt],
      );
    }
    for (const file of files) {
      await conn.query(
        `INSERT INTO stored_files
         (id, bucket, path, content_type, byte_length, sha256, bytes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [file.id, file.bucket, file.path, file.contentType, file.bytes.length, file.sha256, file.bytes, file.createdAt, file.updatedAt],
      );
    }
    const checked = await verify(conn, snapshot, accounts, files);
    for (const row of checked.counts || []) console.log(`${row.table}: supabase ${row.source}, mysql ${row.dest}`);
    if (!checked.ok) {
      await conn.rollback();
      for (const problem of checked.problems) console.error(problem);
      console.error("Copy was rolled back.");
      return checked;
    }
    await conn.commit();
    return checked;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // The transaction is already closed.
    }
    throw error;
  }
}

function sourceConfigProblems() {
  const problems = [];
  if (!mysqlUrl()) problems.push("MySQL connection is not set. Set MYSQL_DATABASE_URL, or DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD.");
  if (!process.env.DIRECT_URL && !process.env.SUPABASE_DATABASE_URL && !process.env.DATABASE_URL) {
    problems.push("Supabase read connection is not set. DIRECT_URL, SUPABASE_DATABASE_URL, or DATABASE_URL is required.");
  }
  if (!String(process.env.SUPABASE_URL || "").trim()) problems.push("SUPABASE_URL is not set");
  if (!String(process.env.SUPABASE_SECRET_KEY || "").trim()) problems.push("SUPABASE_SECRET_KEY is not set");
  const ssl = String(process.env.MYSQL_SSL || "").trim();
  if (ssl !== "verify" && ssl !== "off") problems.push("MYSQL_SSL must be verify or off");
  return problems;
}

async function main() {
  const preview = process.env.PREVIEW_DIAGNOSTIC === "1";
  if (preview && process.argv.includes("--execute")) {
    console.error("Preview diagnostic cannot run with --execute.");
    process.exitCode = 2;
    return;
  }
  const preflight = process.argv.includes("--preflight");
  if (preflight && process.argv.includes("--execute")) {
    console.error("Preflight cannot run with --execute.");
    process.exitCode = 2;
    return;
  }
  if (!preview) loadEnv();
  if (!preflight && !process.argv.includes("--execute")) {
    printStatus();
    console.log("Pass --execute only after the GoDaddy database name is confirmed.");
    return;
  }
  if (preflight) {
    const readProblems = [];
    if (!process.env.DIRECT_URL && !process.env.SUPABASE_DATABASE_URL && !process.env.DATABASE_URL) {
      readProblems.push("Supabase read connection is not set. DIRECT_URL, SUPABASE_DATABASE_URL, or DATABASE_URL is required.");
    }
    if (!String(process.env.SUPABASE_URL || "").trim()) readProblems.push("SUPABASE_URL is not set");
    if (!String(process.env.SUPABASE_SECRET_KEY || "").trim()) readProblems.push("SUPABASE_SECRET_KEY is not set");
    if (readProblems.length) {
      for (const problem of readProblems) console.error(problem);
      process.exitCode = 2;
      return;
    }
  }
  const problems = preflight ? [] : sourceConfigProblems();
  let identity = null;
  if (!preflight && mysqlUrl()) {
    try {
      identity = mysqlIdentity(mysqlUrl());
      problems.push(...replacementProblems(identity, process.env.MYSQL_TARGET_DATABASE, process.env.MYSQL_REPLACE_TEST_DATA));
    } catch (error) {
      problems.push(error instanceof Error ? error.message : "MySQL connection could not be read");
    }
  }
  if (!preflight && (problems.length || !identity)) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 2;
    return;
  }
  if (!preflight) console.log(`Confirmed target database ${identity.database} at ${identity.host}:${identity.port}`);
  console.log(`Reading Supabase at ${publicHost(process.env.DIRECT_URL || process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL || "", "5432")}`);
  const source = await readSupabaseComplete();
  if (!preflight) {
    try {
      const backup = writeLocalBackup(source.snapshot);
      console.log(`Saved a gym snapshot outside the repo (${backup.bytes} bytes). Password hashes and file bytes were not included. Supabase was not changed.`);
    } catch {
      console.log("A gym snapshot file was not written. Supabase was not changed.");
    }
  }
  const accountCheck = validateAccounts(source.snapshot, source.users);
  const referenceCheck = collectFileReferences(source.snapshot);
  const downloaded = await downloadObjects(source.objects);
  const fileCheck = validateFiles({ ...source, references: referenceCheck.references }, downloaded.downloads);
  const blocking = [...accountCheck.problems, ...referenceCheck.problems, ...downloaded.problems, ...fileCheck.problems];
  if (replacementBlocked(blocking)) {
    for (const problem of blocking) console.error(problem);
    console.error("MySQL was not changed.");
    process.exitCode = 1;
    return;
  }
  for (const notice of [...accountCheck.notices, ...fileCheck.notices]) console.log(`Notice: ${notice}`);
  const largest = fileCheck.files.reduce((size, file) => Math.max(size, file.bytes.length), 0);
  console.log(`Prepared ${accountCheck.accounts.length} login accounts and ${fileCheck.files.length} files. Largest file is ${largest} bytes.`);
  console.log(`Supabase sessions are not copied (${source.sessions.present ? source.sessions.count : "table missing"} sessions, ${source.refreshTokens.present ? source.refreshTokens.count : "table missing"} refresh tokens).`);
  if (preflight) {
    const withoutProfile = accountCheck.accounts.filter((account) => !account.hasProfile).length;
    console.log(`Preflight passed. Login accounts ${accountCheck.accounts.length}. Accounts without a profile ${withoutProfile}. Stored files ${fileCheck.files.length}. MySQL was not contacted.`);
    return;
  }

  const conn = await connectMysqlMode(String(process.env.MYSQL_SSL).trim());
  try {
    const current = await conn.query("SELECT DATABASE() AS db, @@version AS version, @@max_allowed_packet AS packet");
    const database = String(field(current[0], ["db"]) || "");
    const version = String(field(current[0], ["version"]) || "");
    const packet = Number(field(current[0], ["packet"]));
    console.log(`MySQL server database ${database}, version ${version}, max_allowed_packet ${packet}`);
    if (database !== identity.database) {
      console.error(`Server database ${database} does not match confirmed database ${identity.database}`);
      process.exitCode = 1;
      return;
    }
    if (!Number.isInteger(packet) || (largest > 0 && largest + PACKET_HEADROOM >= packet)) {
      console.error(`max_allowed_packet ${packet} cannot store the largest file of ${largest} bytes`);
      process.exitCode = 1;
      return;
    }
    applyMigrations();
    const applied = await migrationNames(conn);
    const names = applied.map((row) => row.name).sort();
    if (names.join("\n") !== [...MIGRATIONS].sort().join("\n") || applied.some((row) => !row.finished || row.rolledBack)) {
      console.error(`Expected the MySQL migrations. Found ${names.filter(Boolean).join(", ") || "none"}.`);
      process.exitCode = 1;
      return;
    }
    const present = new Set(await tableNames(conn));
    const known = new Set([...TABLES, "login_accounts", "refresh_tokens", "stored_files", "_prisma_migrations", "gym_cutover"]);
    const unknown = [...present].filter((table) => !known.has(table));
    if (unknown.length) {
      console.error(`Unlisted destination tables: ${unknown.join(", ")}. Nothing was deleted.`);
      process.exitCode = 1;
      return;
    }
    for (const table of [...TABLES, "login_accounts", "refresh_tokens", "stored_files"]) {
      if (!present.has(table)) {
        console.error(`Destination is missing ${table}. Nothing was deleted.`);
        process.exitCode = 1;
        return;
      }
    }
    for (const table of TABLES) {
      const dest = (await columnNames(conn, table)).sort();
      const sourceColumns = source.snapshot[table].columns.map((column) => column.name.toLowerCase()).sort();
      if (dest.join("\n") !== sourceColumns.join("\n")) {
        console.error(`${table} columns do not match. Nothing was deleted.`);
        process.exitCode = 1;
        return;
      }
    }
    const checked = await copyAndVerify(conn, present, source.snapshot, accountCheck.accounts, fileCheck.files);
    if (!checked.ok) {
      process.exitCode = 1;
      return;
    }
    const committed = await verifyDestination(conn, source.snapshot, accountCheck.accounts, fileCheck.files);
    if (!committed.ok) {
      for (const problem of committed.problems) console.error(problem);
      console.error("The copy committed, then the second read did not match.");
      process.exitCode = 1;
      return;
    }
    const unreferenced = fileCheck.files.filter((file) => !file.referenced);
    console.log(`Login accounts ${accountCheck.accounts.length}. Stored files ${fileCheck.files.length}. Referenced files ${fileCheck.files.length - unreferenced.length}.`);
    for (const file of unreferenced) console.log(`Copied unreferenced file ${file.bucket}/${file.path}`);
    console.log("Verification passed. Production cutover was not marked. Supabase was not changed. Maya checkout was not called.");
  } finally {
    await conn.end();
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function emptySnapshot() {
  const snapshot = {};
  for (const table of TABLES) snapshot[table] = { columns: [{ name: "id", dataType: "text" }], rows: [] };
  return snapshot;
}

function mockConnection() {
  const state = { began: false, committed: false, rolledBack: false, calls: [] };
  return {
    state,
    async beginTransaction() {
      state.began = true;
    },
    async commit() {
      state.committed = true;
    },
    async rollback() {
      state.rolledBack = true;
    },
    async query(sql, params) {
      state.calls.push({ sql: String(sql), params });
      return [];
    },
  };
}

const EXPECTED_TABLES = [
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

async function selfTest() {
  gymSelfTest();
  const savedSupabaseUrl = process.env.SUPABASE_URL;
  try {
    const local = replacementProblems(
      { host: "127.0.0.1", port: "3306", database: "fitness_infinity_test" },
      "fitness_infinity_test",
      REPLACE_CONFIRMATION,
    );
    assert(local.some((problem) => problem.includes("local")), "local database was allowed");
    const emptyLocal = replacementProblems(
      { host: "localhost", port: "3306", database: "fitness_infinity_migrate_empty" },
      "fitness_infinity_migrate_empty",
      REPLACE_CONFIRMATION,
    );
    assert(emptyLocal.some((problem) => problem.includes("local")), "empty local database was allowed");
    const mismatch = replacementProblems({ host: "db.example", port: "3306", database: "other" }, "confirmed", REPLACE_CONFIRMATION);
    assert(mismatch.some((problem) => problem.includes("does not match")), "database mismatch was allowed");
    const unconfirmed = replacementProblems({ host: "db.example", port: "3306", database: "confirmed" }, "confirmed", "yes");
    assert(unconfirmed.length > 0, "replacement flag was not required");

    assert(MIGRATIONS.length === 4, "expected four MySQL migrations");
    assert(MIGRATIONS[0] === "20261202180000_mysql_init", "init migration is missing");
    assert(MIGRATIONS[1] === "20261202193000_login_and_files", "login and file migration is missing");
    assert(MIGRATIONS[2] === "20261202200000_email_change_confirmation", "email confirmation migration is missing");
    assert(MIGRATIONS[3] === "20261202210000_login_without_profile", "login profile migration is missing");
    const migrationDir = path.join(repoRoot(), "prisma", "migrations");
    const migrationFolders = fs
      .readdirSync(migrationDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    assert(migrationFolders.join("\n") === [...MIGRATIONS].sort().join("\n"), "prisma/migrations does not contain only the MySQL migrations");
    const initSql = fs.readFileSync(path.join(migrationDir, MIGRATIONS[0], "migration.sql"), "utf8");
    const loginSql = fs.readFileSync(path.join(migrationDir, MIGRATIONS[1], "migration.sql"), "utf8");
    const emailSql = fs.readFileSync(path.join(migrationDir, MIGRATIONS[2], "migration.sql"), "utf8");
    assert(initSql.includes("CREATE TABLE `profiles`") && initSql.includes("CREATE TABLE `gym_settings`"), "init migration is missing gym tables");
    assert(loginSql.includes("CREATE TABLE `login_accounts`") && loginSql.includes("CREATE TABLE `stored_files`"), "login migration is missing accounts or files");
    assert(emailSql.includes("pending_email"), "email migration is missing the confirmation columns");
    const loginWithoutProfile = fs.readFileSync(path.join(migrationDir, MIGRATIONS[3], "migration.sql"), "utf8");
    assert(loginWithoutProfile.includes("DROP FOREIGN KEY `login_accounts_id_fkey`"), "login accounts still require a profile");

    assert(TABLES.length === 28, "expected 28 gym tables");
    assert([...TABLES].sort().join("\n") === [...EXPECTED_TABLES].sort().join("\n"), "gym table list changed");
    assert(EXPECTED_TABLES.every((table) => CLEAR_TABLES.includes(table)), "a gym table would not be replaced");
    assert(CLEAR_TABLES.includes("login_accounts") && CLEAR_TABLES.includes("stored_files"), "clear list is missing accounts or files");
    assert(FOREIGN_KEYS.length >= 30, "foreign key list changed");

    const passwordHash = `$2a$10$${"".padEnd(53, "a")}`;
    assert(bcryptHashCompatible(passwordHash), "bcrypt check rejected a compatible hash");
    assert(!bcryptHashCompatible("plain-password"), "bcrypt check accepted plain text");
    assert(!bcryptHashCompatible(`${passwordHash}x`), "bcrypt check accepted a hash of the wrong length");
    const profileId = "11111111-1111-4111-8111-111111111111";
    const createdAt = "2026-01-01T00:00:00.000Z";
    const goodUser = {
      id: profileId,
      email: "member@gym.test",
      passwordHash,
      emailConfirmedAt: createdAt,
      emailChange: null,
      bannedUntil: null,
      deletedAt: null,
      createdAt,
      updatedAt: createdAt,
      isSsoUser: false,
    };
    const goodSnapshot = emptySnapshot();
    goodSnapshot.profiles.rows = [{ id: profileId, email: "member@gym.test" }];
    const goodAccounts = validateAccounts(goodSnapshot, [goodUser]);
    assert(goodAccounts.problems.length === 0, "compatible account was rejected");
    assert(goodAccounts.accounts.length === 1, "compatible account was not prepared");
    assert(goodAccounts.accounts[0].passwordHash === passwordHash, "password hash was not preserved");
    assert(goodAccounts.accounts[0].emailConfirmedAt === "2026-01-01 00:00:00.000", "confirmation time was not preserved");
    const orphanId = "22222222-2222-4222-8222-222222222222";
    const preserved = validateAccounts(goodSnapshot, [goodUser, { ...goodUser, id: orphanId, email: "orphan@gym.test" }]);
    assert(preserved.problems.length === 0, "account without a profile was rejected");
    assert(preserved.accounts.length === 2, "account without a profile was not preserved");
    assert(preserved.accounts[1].passwordHash === passwordHash && preserved.accounts[1].hasProfile === false, "profile-less hash was not preserved");
    const badHash = validateAccounts(goodSnapshot, [{ ...goodUser, passwordHash: "plain-password" }]);
    assert(badHash.problems.some((problem) => problem.includes("bcrypt")), "plain password was accepted");
    assert(replacementBlocked(badHash.problems), "failed account validation was allowed to continue");

    process.env.SUPABASE_URL = "https://example.supabase.co";
    const parsed = storagePathFromValue(
      "https://example.supabase.co/storage/v1/object/public/training-payment-qr/qr/gym.png",
      "training-payment-qr",
    );
    assert(parsed.path === "qr/gym.png", "GCash storage URL was not parsed");
    assert(storagePathFromValue("../secret.png", "profile-images").error, "unsafe path was accepted");
    const gcash = [
      ["gym_settings", "qr_storage_path", "qr/gym.png"],
      ["gym_settings", "membership_qr_path", "qr/membership.png"],
      ["trainers", "payment_qr_path", "qr/trainer.png"],
      ["memberships", "proof_storage_path", "proof/membership.png"],
      ["payments", "proof_storage_path", "proof/session.png"],
      ["profiles", "avatar_path", "member/photo.jpg"],
      ["site_images", "storage_path", "gallery/home.jpg"],
      ["trainer_certificates", "file_storage_path", "certificates/proof.pdf"],
    ];
    const fileSnapshot = emptySnapshot();
    for (const [table, column, objectPath] of gcash) {
      fileSnapshot[table].rows.push({ id: profileId, [column]: objectPath });
    }
    const references = collectFileReferences(fileSnapshot);
    assert(references.problems.length === 0, "known file paths were rejected");
    for (const [table, column, objectPath] of gcash) {
      const source = FILE_REFERENCES.find((item) => item.table === table && item.column === column);
      assert(source, `${table}.${column} is not copied`);
      assert(
        references.references.some((item) => item.bucket === source.bucket && item.path === objectPath),
        `${table}.${column} was not kept`,
      );
    }
    const paymentFiles = FILE_REFERENCES.filter((item) => item.bucket === "training-payment-qr")
      .map((item) => `${item.table}.${item.column}`)
      .sort();
    assert(
      paymentFiles.join(",") ===
        [
          "gym_settings.membership_qr_path",
          "gym_settings.qr_storage_path",
          "memberships.proof_storage_path",
          "payments.proof_storage_path",
          "trainers.payment_qr_path",
        ].sort().join(","),
      "GCash QR and proof paths are not all in the payment bucket",
    );
    const qrBytes = Buffer.from("gcash-qr");
    const qrSha = createHash("sha256").update(qrBytes).digest("hex");
    const fileId = "22222222-2222-4222-8222-222222222222";
    const qrObject = {
      id: fileId,
      bucket: "training-payment-qr",
      name: "qr/gym.png",
      metadata: { size: qrBytes.length, mimetype: "image/png" },
      createdAt,
      updatedAt: createdAt,
    };
    const downloads = new Map([[objectKey("training-payment-qr", "qr/gym.png"), { bytes: qrBytes, sha256: qrSha, contentType: "image/png" }]]);
    const qrReferences = references.references.filter((item) => item.bucket === "training-payment-qr" && item.path === "qr/gym.png");
    const validFile = validateFiles({ buckets: [], objects: [qrObject], references: qrReferences }, downloads);
    assert(validFile.problems.length === 0, "matching GCash file was rejected");
    assert(validFile.files[0].sha256 === qrSha, "file SHA-256 was not preserved");
    assert(validFile.files[0].bytes.length === qrBytes.length, "file byte length was not preserved");
    const missingQr = validateFiles({ buckets: [], objects: [], references: qrReferences }, new Map());
    assert(missingQr.problems.some((problem) => problem.includes("qr/gym.png")), "missing GCash QR was skipped");
    assert(replacementBlocked(missingQr.problems), "missing file was allowed to continue");
    const shortDownload = new Map([[objectKey("training-payment-qr", "qr/gym.png"), { bytes: Buffer.from("short"), sha256: "abc", contentType: "image/png" }]]);
    const wrongSize = validateFiles({ buckets: [], objects: [qrObject], references: qrReferences }, shortDownload);
    assert(wrongSize.problems.some((problem) => problem.includes("metadata")), "wrong file size was accepted");
    const unknownBucket = validateFiles(
      { buckets: [{ bucket: "other-bucket", count: 1 }], objects: [], references: [] },
      new Map(),
    );
    assert(unknownBucket.problems.some((problem) => problem.includes("other-bucket")), "unknown storage bucket was skipped");

    const blockedConn = mockConnection();
    if (!replacementBlocked(badHash.problems)) {
      await copyAndVerify(blockedConn, new Set(), emptySnapshot(), [], [], async () => ({ ok: true, problems: [], counts: [] }));
    }
    assert(blockedConn.state.calls.length === 0 && !blockedConn.state.began, "failed validation deleted destination data");

    const rollbackConn = mockConnection();
    const rollback = await copyAndVerify(
      rollbackConn,
      new Set(),
      emptySnapshot(),
      goodAccounts.accounts,
      validFile.files,
      async () => ({ ok: false, problems: ["stored file SHA-256 differs"], counts: [] }),
    );
    assert(rollback.ok === false, "failed verification was treated as success");
    assert(rollbackConn.state.began, "verification failure did not open a transaction");
    assert(rollbackConn.state.rolledBack, "verification failure did not roll back");
    assert(!rollbackConn.state.committed, "verification failure committed destination data");
    assert(
      rollbackConn.state.calls.some((call) => call.sql.includes("password_hash") && call.params?.[2] === passwordHash),
      "rollback transaction did not keep the original password hash",
    );
    assert(
      rollbackConn.state.calls.some((call) => call.sql.includes("stored_files") && call.params?.[5] === qrSha && call.params?.[4] === qrBytes.length),
      "rollback transaction did not keep the file SHA-256 and byte length",
    );
    for (const table of EXPECTED_TABLES) {
      assert(
        rollbackConn.state.calls.some((call) => call.sql === `DELETE FROM \`${table}\``),
        `${table} was not included in the replacement`,
      );
    }

    const commitConn = mockConnection();
    const committed = await copyAndVerify(
      commitConn,
      new Set(),
      emptySnapshot(),
      [],
      [],
      async () => ({ ok: true, problems: [], counts: [] }),
    );
    assert(committed.ok === true, "successful verification was rolled back");
    assert(commitConn.state.committed && !commitConn.state.rolledBack, "successful verification did not commit");
  } finally {
    if (savedSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = savedSupabaseUrl;
  }
}

if (process.argv.includes("--self-test")) {
  selfTest()
    .then(() => console.log("complete migration self-test passed"))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
} else {
  main().catch((error) => {
    console.error(redactText(error instanceof Error ? error.stack || error.message : error));
    process.exit(1);
  });
}
