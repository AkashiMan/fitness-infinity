const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

for (const key of ["NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR"]) {
  const value = process.env[key];
  if (!value) continue;
  try {
    fs.accessSync(value, fs.constants.R_OK);
  } catch {
    delete process.env[key];
  }
}

function run(command, args, env) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status || 1);
}

function connectionSettings(env) {
  const explicit = String(env.MYSQL_DATABASE_URL || "").trim();
  if (explicit) return { url: explicit, source: "MYSQL_DATABASE_URL" };
  const host = String(env.DB_HOST || "").trim();
  const user = String(env.DB_USER || "").trim();
  const database = String(env.DB_NAME || "").trim();
  const port = String(env.DB_PORT || "").trim() || "3306";
  const password = env.DB_PASSWORD ?? "";
  if (!host || !user || !database) return { url: "", source: "missing" };
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) return { url: "", source: "port" };
  const url = `mysql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`;
  return { url, source: "DB_HOST" };
}

function readMysqlTarget(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const port = Number(parsed.port || 3306);
  if (parsed.protocol !== "mysql:" || !parsed.hostname || !database) return null;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host: parsed.hostname, port, database };
}

function runtimeEnv(base) {
  const env = { ...base };
  delete env.DATABASE_URL;
  delete env.DIRECT_URL;
  delete env.SUPABASE_DATABASE_URL;
  return env;
}

function apiEntry() {
  if (fs.existsSync(path.join(process.cwd(), "dist", "main.js"))) return "dist/main.js";
  return path.join("apps", "api", "dist", "main.js");
}

function startupSteps(entry) {
  return [
    ["generate", "--schema", "prisma/schema.prisma"],
    ["scripts/patch-prisma-client.js"],
    ["migrate", "deploy", "--schema", "prisma/schema.prisma"],
    [entry],
  ];
}

function settingState(name) {
  return String(process.env[name] || "").trim() ? "present" : "missing";
}

function reportRequiredSettings() {
  for (const name of ["JWT_SECRET", "PUBLIC_API_ORIGIN", "CORS_ORIGIN", "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "ATTENDANCE_QR_SECRET"]) {
    console.log(`${name}: ${settingState(name)}`);
  }
  const mayaEnabled = process.env.MAYA_ENV === "sandbox"
    && String(process.env.MAYA_PUBLIC_KEY || "").trim()
    && String(process.env.MAYA_SECRET_KEY || "").trim();
  if (mayaEnabled) {
    console.error("Maya checkout is enabled. Leave the Maya keys unset.");
    process.exit(1);
  }
}

function prepareCheck() {
  const password = "p@ss:/?# word";
  const built = connectionSettings({
    DB_HOST: "10.0.0.8",
    DB_PORT: "3306",
    DB_NAME: "db_example",
    DB_USER: "app user",
    DB_PASSWORD: password,
  });
  const parsed = new URL(built.url);
  if (built.source !== "DB_HOST") throw new Error("DB_* connection was not used");
  if (decodeURIComponent(parsed.username) !== "app user") throw new Error("database user was not encoded");
  if (decodeURIComponent(parsed.password) !== password) throw new Error("database password was not encoded");
  if (parsed.hostname !== "10.0.0.8" || parsed.pathname !== "/db_example" || parsed.port !== "3306") {
    throw new Error("database host was not preserved");
  }
  const preferred = connectionSettings({
    MYSQL_DATABASE_URL: "mysql://explicit:secret@db.example:3306/kept",
    DB_HOST: "10.0.0.9",
    DB_USER: "other",
    DB_NAME: "other",
    DB_PASSWORD: "other",
  });
  if (preferred.source !== "MYSQL_DATABASE_URL" || !preferred.url.includes("/kept")) {
    throw new Error("explicit MySQL URL was replaced");
  }
  if (connectionSettings({}).url) throw new Error("missing connection was accepted");
  if (connectionSettings({ DB_HOST: "10.0.0.8", DB_USER: "app", DB_NAME: "db", DB_PORT: "bad" }).source !== "port") {
    throw new Error("invalid port was accepted");
  }
  if (!readMysqlTarget(built.url)) throw new Error("encoded connection could not be read");
  if (readMysqlTarget("postgres://db.example/gym")) throw new Error("postgres connection was accepted");
  const steps = startupSteps("dist/main.js");
  const flat = steps.map((step) => step.join(" ")).join("\n");
  if (!flat.startsWith("generate --schema prisma/schema.prisma")) throw new Error("Prisma generate is not first");
  if (!flat.includes("migrate deploy --schema prisma/schema.prisma")) throw new Error("pending migrations are not applied with migrate deploy");
  if (!flat.endsWith("dist/main.js")) throw new Error("startup does not end with dist/main.js");
  if (flat.includes("godaddy-start") || flat.includes("copy-gym") || flat.includes("complete-mysql-migration")) {
    throw new Error("startup includes a data copy");
  }
  const entry = apiEntry();
  if (!entry.endsWith(`${path.sep}main.js`) && entry !== "dist/main.js") throw new Error("API entry is not dist/main.js");
  if (!entry.includes(`${path.sep}dist${path.sep}`) && entry !== "dist/main.js") throw new Error("API entry is not dist/main.js");
  console.log("mysql startup preparation passed");
}

if (process.argv.includes("--prepare-check")) {
  try {
    prepareCheck();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
  return;
}

const prepared = connectionSettings(process.env);
if (!prepared.url) {
  if (prepared.source === "port") console.error("DB_PORT is not a valid port.");
  else console.error("MySQL connection is not set. Set MYSQL_DATABASE_URL, or DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD.");
  process.exit(1);
}
const target = readMysqlTarget(prepared.url);
if (!target) {
  console.error("MySQL connection could not be read.");
  process.exit(1);
}
process.env.MYSQL_DATABASE_URL = prepared.url;
console.log(`MySQL connection source ${prepared.source}. Database ${target.database} at ${target.host}:${target.port}.`);
reportRequiredSettings();

const prismaCli = path.join(process.cwd(), "node_modules", "prisma", "build", "index.js");
const appEnv = runtimeEnv(process.env);
run(process.execPath, [prismaCli, "generate", "--schema", "prisma/schema.prisma"], appEnv);
run(process.execPath, ["scripts/patch-prisma-client.js"], appEnv);
run(process.execPath, [prismaCli, "migrate", "deploy", "--schema", "prisma/schema.prisma"], appEnv);

const clientDir = path.join(process.cwd(), "node_modules", ".prisma", "client");
const dest = path.join(process.cwd(), "dist", "generated");
fs.mkdirSync(dest, { recursive: true });
for (const name of ["query_compiler_bg.js", "query_compiler_bg.wasm"]) {
  const source = path.join(clientDir, name);
  if (!fs.existsSync(source)) {
    console.error("Missing " + source);
    process.exit(1);
  }
  fs.copyFileSync(source, path.join(dest, name));
}

const entry = apiEntry();
if (!fs.existsSync(path.join(process.cwd(), entry))) {
  console.error("Missing " + entry);
  process.exit(1);
}
run(process.execPath, [entry], appEnv);
