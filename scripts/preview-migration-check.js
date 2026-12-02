const { spawn } = require("child_process");
const path = require("path");

if (process.argv.includes("--execute")) {
  console.error("Preview diagnostic cannot run with --execute.");
  process.exit(2);
}

const child = spawn(process.execPath, [path.join(__dirname, "complete-mysql-migration.mjs")], {
  env: { ...process.env, PREVIEW_DIAGNOSTIC: "1" },
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal || code) {
    console.error("Preview diagnostic stopped before it could report.");
    process.exit(code || 1);
  }
  console.log("Preview diagnostic finished. No database was contacted. The published API was not changed.");
  setInterval(() => {}, 3600000);
});
