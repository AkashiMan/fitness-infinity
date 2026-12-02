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

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", env: process.env });
  if (result.status !== 0) process.exit(result.status || 1);
}

run("npx", ["prisma", "generate", "--schema", "prisma/schema.prisma"]);
run("node", ["scripts/patch-prisma-client.js"]);
run("node", ["scripts/copy-gym-to-mysql.mjs"]);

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

run("node", ["dist/main.js"]);
