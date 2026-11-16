import { existsSync } from "node:fs";
import path from "node:path";

// path.join(__dirname, "literal") is the pattern the Vercel file tracer follows.
// A renamed join() import is ignored, so the compiler files never shipped.
const compilerJs = path.join(__dirname, "generated", "query_compiler_bg.js");
const compilerWasm = path.join(__dirname, "generated", "query_compiler_bg.wasm");
void existsSync(compilerJs);
void existsSync(compilerWasm);
