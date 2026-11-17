const fs = require("fs");
const path = require("path");

const file = path.join(__dirname, "..", "node_modules", ".prisma", "client", "index.js");
let source = fs.readFileSync(file, "utf8");

const helper = `function fitnessCompilerFile(name) {
  const path = require("path");
  const fs = require("fs");
  const candidates = [
    path.join(__dirname, name),
    path.join(config.dirname, name),
    path.join("/var/src", "generated", name),
    path.join("/var/task", "src", "generated", name),
    path.join("/var/task", "generated", name),
    path.join("/var/task", "apps", "api", "src", "generated", name),
    path.join(process.cwd(), "src", "generated", name),
    path.join(process.cwd(), "generated", name),
    path.join(process.cwd(), "node_modules", ".prisma", "client", name),
    path.join(process.cwd(), "apps", "api", "dist", "generated", name),
    path.join(process.cwd(), "apps", "api", "src", "generated", name),
  ];
  const found = candidates.find((candidate) => {
    try {
      return fs.existsSync(candidate);
    } catch {
      return false;
    }
  });
  if (!found) throw new Error("Prisma query compiler file was not deployed: " + name);
  return found;
}
`;

if (!source.includes("function fitnessCompilerFile")) {
  const anchor = "const fs = require('fs')";
  if (!source.includes(anchor)) {
    console.error("Could not find the Prisma client runtime anchor.");
    process.exit(1);
  }
  source = source.replace(anchor, `${helper}\n${anchor}`);
}

source = source.replaceAll(
  "getRuntime: async () => require('./query_compiler_bg.js')",
  "getRuntime: async () => require(fitnessCompilerFile('query_compiler_bg.js'))",
);
source = source.replaceAll(
  "require('path').join(config.dirname, 'query_compiler_bg.wasm')",
  "fitnessCompilerFile('query_compiler_bg.wasm')",
);
source = source.replaceAll(
  "require('path').join(__dirname, 'query_compiler_bg.wasm')",
  "fitnessCompilerFile('query_compiler_bg.wasm')",
);

if (!source.includes("fitnessCompilerFile('query_compiler_bg.wasm')")) {
  console.error("Could not find the query compiler path in the generated Prisma client.");
  process.exit(1);
}

fs.writeFileSync(file, source);
console.log("Included the Prisma query compiler in the client build.");
