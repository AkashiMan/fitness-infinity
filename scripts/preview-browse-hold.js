const http = require("http");
const fs = require("fs");

if (process.argv.includes("--execute")) {
  console.error("Preview browse holder cannot run with --execute.");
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

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("PORT is missing.");
  process.exit(1);
}

const server = http.createServer((_req, res) => {
  res.writeHead(200, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end("Preview is running. This process does not connect to a database.\n");
});

server.listen(port, () => {
  console.log("Preview browse holder is listening. No database was contacted.");
});
