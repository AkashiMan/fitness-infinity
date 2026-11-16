const fs = require("fs");
const path = require("path");

const file = path.join(__dirname, "..", "node_modules", ".prisma", "client", "index.js");
const source = fs.readFileSync(file, "utf8");
const from = "require('path').join(config.dirname, 'query_compiler_bg.wasm')";
const to = "require('path').join(__dirname, 'query_compiler_bg.wasm')";

if (source.includes(to)) {
  console.log("Prisma client already includes the query compiler.");
  process.exit(0);
}

if (!source.includes(from)) {
  console.error("Could not find the query compiler path in the generated Prisma client.");
  process.exit(1);
}

fs.writeFileSync(file, source.replace(from, to));
console.log("Included the Prisma query compiler in the client build.");
