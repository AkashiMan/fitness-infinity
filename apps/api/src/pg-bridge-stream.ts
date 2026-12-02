import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";
import type { Socket } from "node:net";
import { Duplex } from "node:stream";

const HANDSHAKE_MS = 10_000;

export function pgBridgeStream(bridgeUrl: string, secret: string) {
  return () => new PgBridgeSocket(bridgeUrl, secret);
}

class PgBridgeSocket extends Duplex {
  private raw: Socket | null = null;
  private request: http.ClientRequest | null = null;
  private pending = Buffer.alloc(0);
  private finished = false;

  constructor(
    private readonly bridgeUrl: string,
    private readonly secret: string,
  ) {
    super();
  }

  setNoDelay() {
    return this;
  }

  setKeepAlive() {
    return this;
  }

  connect(_port?: number, _host?: string) {
    if (this.finished) return this;
    const target = new URL(this.bridgeUrl);
    const secure = target.protocol === "https:" || target.protocol === "wss:";
    if (!secure && target.protocol !== "http:" && target.protocol !== "ws:") {
      this.fail(new Error("Database bridge address must use https or wss"));
      return this;
    }
    const transport = secure ? https : http;
    const key = crypto.randomBytes(16).toString("base64");
    const request = transport.request({
      protocol: secure ? "https:" : "http:",
      hostname: target.hostname,
      port: target.port || (secure ? 443 : 80),
      path: `${target.pathname}${target.search}`,
      method: "GET",
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": key,
        "X-Bridge-Secret": this.secret,
      },
    });
    this.request = request;
    const timer = setTimeout(() => {
      this.fail(new Error("Database bridge timed out before it connected"));
    }, HANDSHAKE_MS);
    const stopTimer = () => clearTimeout(timer);
    request.once("upgrade", (_response, socket) => {
      stopTimer();
      if (this.finished) {
        socket.destroy();
        return;
      }
      this.raw = socket;
      socket.on("data", (chunk: Buffer) => this.consume(chunk));
      socket.on("error", (error) => this.fail(error));
      socket.on("close", () => this.fail(new Error("Database bridge closed")));
      this.emit("connect");
    });
    request.once("response", (response) => {
      stopTimer();
      response.resume();
      this.fail(new Error(`Database bridge refused the connection (${response.statusCode ?? 0})`));
    });
    request.once("error", (error) => {
      stopTimer();
      this.fail(error);
    });
    request.end();
    return this;
  }

  private fail(error: Error) {
    if (this.finished) return;
    this.finished = true;
    this.destroy(error);
  }

  _read() {
    this.raw?.resume();
  }

  _write(chunk: Buffer, _encoding: BufferEncoding, callback: (error?: Error | null) => void) {
    if (!this.raw) {
      callback(new Error("Database bridge is not connected"));
      return;
    }
    this.raw.write(clientFrame(chunk), callback);
  }

  _destroy(error: Error | null, callback: (error: Error | null) => void) {
    this.finished = true;
    this.request?.destroy();
    this.request = null;
    this.raw?.destroy();
    this.raw = null;
    callback(error);
  }

  private consume(chunk: Buffer) {
    this.pending = Buffer.concat([this.pending, chunk]);
    while (this.pending.length >= 2) {
      const opcode = this.pending[0] & 0x0f;
      const second = this.pending[1];
      const masked = (second & 0x80) !== 0;
      let length = second & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (this.pending.length < 4) return;
        length = this.pending.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.pending.length < 10) return;
        const wide = this.pending.readBigUInt64BE(2);
        if (wide > BigInt(Number.MAX_SAFE_INTEGER)) {
          this.destroy(new Error("Database bridge frame is too large"));
          return;
        }
        length = Number(wide);
        offset = 10;
      }
      const maskLength = masked ? 4 : 0;
      if (this.pending.length < offset + maskLength + length) return;
      const mask = masked ? this.pending.subarray(offset, offset + 4) : null;
      offset += maskLength;
      const payload = Buffer.from(this.pending.subarray(offset, offset + length));
      if (mask) {
        for (let index = 0; index < payload.length; index += 1) payload[index] ^= mask[index % 4];
      }
      this.pending = this.pending.subarray(offset + length);
      this.dispatch(opcode, payload);
    }
  }

  private dispatch(opcode: number, payload: Buffer) {
    if (opcode === 1 || opcode === 2) {
      if (!this.push(payload)) this.raw?.pause();
      return;
    }
    if (opcode === 8) {
      this.fail(new Error("Database bridge closed"));
      return;
    }
    if (opcode === 9 && this.raw) {
      this.raw.write(clientFrame(payload, 0x8a));
    }
  }
}

function clientFrame(payload: Buffer, header = 0x82) {
  const mask = crypto.randomBytes(4);
  const body = Buffer.from(payload);
  for (let index = 0; index < body.length; index += 1) body[index] ^= mask[index % 4];
  let prefix: Buffer;
  if (body.length < 126) {
    prefix = Buffer.from([header, 0x80 | body.length]);
  } else if (body.length < 65536) {
    prefix = Buffer.alloc(4);
    prefix[0] = header;
    prefix[1] = 0x80 | 126;
    prefix.writeUInt16BE(body.length, 2);
  } else {
    prefix = Buffer.alloc(10);
    prefix[0] = header;
    prefix[1] = 0x80 | 127;
    prefix.writeBigUInt64BE(BigInt(body.length), 2);
  }
  return Buffer.concat([prefix, mask, body]);
}
