const fs = require("fs");
const path = require("path");

const clientDir = path.join(__dirname, "..", "node_modules", ".prisma", "client");
const apiDir = path.join(__dirname, "..", "apps", "api");
const compilerFiles = ["query_compiler_bg.js", "query_compiler_bg.wasm"];
const destinations = [
  path.join(apiDir, "dist", "generated"),
  path.join(apiDir, "src", "generated"),
];

for (const destination of destinations) {
  fs.mkdirSync(destination, { recursive: true });
  const adapter = path.join(apiDir, "src", "generated", "pg-adapter.js");
  if (fs.existsSync(adapter) && destination.endsWith(`${path.sep}dist${path.sep}generated`)) {
    fs.copyFileSync(adapter, path.join(destination, "pg-adapter.js"));
  }
  for (const name of compilerFiles) {
    const source = path.join(clientDir, name);
    if (!fs.existsSync(source)) {
      console.error(`Missing ${source}. Run prisma generate first.`);
      process.exit(1);
    }
    fs.copyFileSync(source, path.join(destination, name));
  }
}

console.log("Copied the Prisma query compiler next to the API.");
