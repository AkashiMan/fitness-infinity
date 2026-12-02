const http = require("http");
const fs = require("fs");
const mariadb = require("mariadb");

const EXPECTED_DATABASE = "db_bvq67v3p1o";

if (process.argv.includes("--execute")) {
  console.error("Preview inspection cannot run with --execute.");
  process.exit(2);
}

for (const key of ["NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR"]) {
  const value = process.env[key];
  if (!value) continue;
  try {
    fs.accessSync(value, fs.constants.R_OK);
  } catch {
    delete process.env[key];
  }
}

function redact(value) {
  let text = String(value || "");
  for (const secret of [process.env.DB_PASSWORD, process.env.DB_USER]) {
    if (secret) text = text.split(secret).join("[redacted]");
  }
  return text
    .replace(/(?:postgres(?:ql)?|mysql|mariadb):\/\/\S+/gi, "database://redacted")
    .replace(/user\s+'[^']*'/gi, "user '[redacted]'")
    .slice(0, 300);
}

function assertReadOnly(sql) {
  if (!/^(SELECT|SET SESSION transaction_read_only\s*=\s*1)\b/i.test(sql)) {
    throw new Error("Blocked statement");
  }
  if (/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|GRANT|REVOKE|LOAD|CALL|HANDLER|LOCK|UNLOCK|RENAME)\b/i.test(sql)) {
    throw new Error("Blocked statement");
  }
}

async function read(conn, sql, params) {
  assertReadOnly(sql);
  return conn.query(sql, params);
}

function identifier(name) {
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error("Unsafe table name");
  return `\`${name}\``;
}

async function openConnection(config) {
  const attempts = [{ label: "verify", ssl: { rejectUnauthorized: true } }, { label: "off", ssl: undefined }];
  let last = null;
  for (const attempt of attempts) {
    let conn = null;
    try {
      conn = await mariadb.createConnection({ ...config, ssl: attempt.ssl, multipleStatements: false, connectTimeout: 20000 });
      await read(conn, "SET SESSION transaction_read_only = 1");
      return { conn, security: attempt.label };
    } catch (error) {
      last = error;
      if (conn) await conn.end().catch(() => {});
    }
  }
  throw last;
}

async function inspect() {
  const host = process.env.DB_HOST?.trim() || "";
  const port = Number(process.env.DB_PORT?.trim() || 3306);
  const database = process.env.DB_NAME?.trim() || "";
  const user = process.env.DB_USER?.trim() || "";
  const password = process.env.DB_PASSWORD ?? "";
  if (!host || !user || !database || !Number.isInteger(port)) {
    console.log("Inspection stopped. A required DB setting is missing.");
    return;
  }
  if (database !== EXPECTED_DATABASE) {
    console.log("Inspection stopped. The database name is not db_bvq67v3p1o.");
    return;
  }

  console.log(`Read-only inspection host ${host} port ${port} database ${database}`);
  const { conn, security } = await openConnection({ host, port, user, password, database });
  try {
    const currentRows = await read(conn, "SELECT DATABASE() AS database_name");
    const current = String(currentRows[0]?.database_name || currentRows[0]?.DATABASE_NAME || "");
    if (current !== EXPECTED_DATABASE) {
      console.log("Inspection stopped. The connected database is not db_bvq67v3p1o.");
      return;
    }
    console.log(`connection security: ${security}`);
    const objects = await read(
      conn,
      "SELECT table_name AS table_name, table_type AS table_type FROM information_schema.tables WHERE table_schema = ? ORDER BY table_type, table_name",
      [EXPECTED_DATABASE],
    );
    const tables = [];
    const views = [];
    for (const row of objects) {
      const name = String(row.table_name || row.TABLE_NAME || "");
      const type = String(row.table_type || row.TABLE_TYPE || "").toUpperCase();
      if (type === "BASE TABLE") tables.push(name);
      else if (type === "VIEW") views.push(name);
    }
    console.log(`tables: ${tables.length}`);
    for (const name of tables) {
      const counts = await read(conn, `SELECT COUNT(*) AS row_count FROM ${identifier(name)}`);
      const count = counts[0]?.row_count ?? counts[0]?.ROW_COUNT;
      console.log(`${name}: ${String(count)}`);
    }
    console.log(`views: ${views.length}`);
    for (const name of views) console.log(`view ${name}: not counted`);
    console.log("Read-only inspection complete. No data was changed.");
  } finally {
    await conn.end().catch(() => {});
  }
}

function stayAlive() {
  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    setInterval(() => {}, 3600000);
    return;
  }
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    res.end("Preview inspection is idle.\n");
  });
  server.listen(port, () => {
    console.log("Preview inspection is idle. The published app was not changed.");
  });
}

inspect()
  .catch((error) => {
    console.error(`Inspection failed: ${redact(error && error.message)}`);
  })
  .finally(stayAlive);
