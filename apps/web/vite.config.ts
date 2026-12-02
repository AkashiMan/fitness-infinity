import { createRequire } from "node:module";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import type { IncomingMessage } from "node:http";

const viteVersion = createRequire(import.meta.url)("vite/package.json").version as string;
const colorEnabled = !process.env.NO_COLOR;
const paint = (open: string, close: string) => (text: string) => colorEnabled ? `${open}${text}${close}` : text;
const green = paint("\x1b[32m", "\x1b[39m");
const yellow = paint("\x1b[33m", "\x1b[39m");
const blue = paint("\x1b[34m", "\x1b[39m");
const red = paint("\x1b[31m", "\x1b[39m");
const bold = paint("\x1b[1m", "\x1b[22m");
const dim = paint("\x1b[2m", "\x1b[22m");
const purple = paint("\x1b[38;2;173;127;168m", "\x1b[39m");

function statusColor(status: number) {
  if (status < 200) return (text: string) => text;
  if (status < 300) return green;
  if (status < 400) return blue;
  if (status < 500) return yellow;
  return red;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, resolve(__dirname, "../.."), "");
  const started = Date.now();
  return {
    logLevel: "warn",
    plugins: [
      react(),
      {
        name: "dev-terminal",
        configureServer(server) {
          server.httpServer?.once("listening", () => {
            const local = server.resolvedUrls?.local?.[0] ?? "http://127.0.0.1:4173/";
            const readyIn = Date.now() - started;
            console.log(bold(purple(`▲ Vite ${viteVersion}`)));
            console.log(`- Local:         ${local}`);
            console.log(`${bold(green("✓"))} Ready in ${readyIn}ms`);
          });
        },
      },
    ],
    envDir: resolve(__dirname, "../.."),
    server: {
      host: "127.0.0.1",
      port: 4173,
      fs: { allow: [resolve(__dirname, "../..")] },
      proxy: {
        "/api": {
          target: "http://127.0.0.1:3001",
          changeOrigin: true,
          configure(proxy) {
            const startedAt = new WeakMap<IncomingMessage, number>();
            proxy.on("proxyReq", (_proxyReq, req) => {
              startedAt.set(req, Date.now());
            });
            proxy.on("proxyRes", (proxyRes, req) => {
              const started = startedAt.get(req) ?? Date.now();
              const total = Date.now() - started;
              const status = proxyRes.statusCode ?? 0;
              console.log(` ${req.method} ${req.url} ${statusColor(status)(String(status))} in ${total}ms${dim(` (application-code: ${total}ms)`)}`);
            });
          },
        },
      },
    },
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || ""),
      "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(
        env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "",
      ),
      "import.meta.env.VITE_API_URL": JSON.stringify(env.VITE_API_URL || process.env.VITE_API_URL || ""),
    },
  };
});
