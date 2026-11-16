import { join } from "node:path";

// Static paths so the Vercel file tracer ships the query compiler with this API.
join(__dirname, "generated", "query_compiler_bg.wasm");
join(__dirname, "generated", "query_compiler_bg.js");
