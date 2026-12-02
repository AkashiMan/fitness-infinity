import http from "node:http";
import { once } from "node:events";
import crypto from "node:crypto";
import type { Duplex } from "node:stream";
import { describe, expect, it } from "vitest";
import { pgBridgeStream } from "./pg-bridge-stream";

function accept(server: http.Server) {
  return new Promise<{ socket: Duplex }>((resolve) => {
    server.on("upgrade", (request, socket) => {
      const key = request.headers["sec-websocket-key"];
      const acceptKey = crypto.createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: "
        + acceptKey
        + "\r\n\r\n",
      );
      resolve({ socket });
    });
  });
}

describe("database bridge stream", () => {
  it("ends the database socket when the bridge closes", async () => {
    const server = http.createServer((_request, response) => response.end("no"));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The test server did not bind");
    const opened = accept(server);
    const stream = pgBridgeStream(`http://127.0.0.1:${address.port}/pg-bridge`, "test-secret")();
    const failed = once(stream, "error");
    stream.connect();
    const { socket } = await opened;
    socket.destroy();
    const [error] = await failed;
    expect((error as Error).message.length).toBeGreaterThan(0);
    expect(stream.destroyed).toBe(true);
    server.close();
  });

  it("treats a wss address as https", async () => {
    const stream = pgBridgeStream("wss://127.0.0.1:1/pg-bridge", "test-secret")();
    const failed = once(stream, "error");
    stream.connect();
    const [error] = await failed;
    expect((error as Error).message).not.toContain("Protocol \"wss:\"");
    expect(stream.destroyed).toBe(true);
  });

  it("fails a handshake that never upgrades", async () => {
    const server = http.createServer((_request, response) => {
      response.writeHead(200);
      response.end("ok");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("The test server did not bind");
    const stream = pgBridgeStream(`http://127.0.0.1:${address.port}/pg-bridge`, "test-secret")();
    const failed = once(stream, "error");
    stream.connect();
    const [error] = await failed;
    expect((error as Error).message).toContain("Database bridge refused the connection (200)");
    server.close();
  });
});
