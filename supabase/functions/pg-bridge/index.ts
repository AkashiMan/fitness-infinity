declare namespace Deno {
  interface Conn {
    read(buffer: Uint8Array): Promise<number | null>;
    write(bytes: Uint8Array): Promise<number>;
    close(): void;
  }
  const env: { get(name: string): string | undefined };
  function serve(handler: (request: Request) => Response): void;
  function upgradeWebSocket(request: Request): { socket: WebSocket; response: Response };
  function connect(options: { hostname: string; port: number }): Promise<Conn>;
}

const host = Deno.env.get("PGHOST") || "aws-1-eu-west-3.pooler.supabase.com";
const port = Number(Deno.env.get("PGPORT") || "6543");
const bridgeSecret = Deno.env.get("BRIDGE_SECRET") || "";

Deno.serve((request) => {
  if (!authorized(request, bridgeSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") {
    return new Response("Expected a websocket", { status: 426 });
  }

  const { socket, response } = Deno.upgradeWebSocket(request);
  socket.binaryType = "arraybuffer";
  let database: Deno.Conn | null = null;
  let closed = false;
  let writeChain = Promise.resolve();
  const queued: Uint8Array[] = [];

  let silence: ReturnType<typeof setTimeout> | undefined;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  const closeBoth = () => {
    if (closed) return;
    closed = true;
    clearTimeout(silence);
    clearTimeout(connectTimer);
    try {
      database?.close();
    } catch {
      // The database socket is already closed.
    }
    try {
      socket.close();
    } catch {
      // The browser socket is already closed.
    }
  };

  const send = (bytes: Uint8Array) => {
    if (!database) {
      queued.push(bytes);
      return;
    }
    const connection = database;
    writeChain = writeChain.then(() => writeAll(connection, bytes)).catch(() => closeBoth());
  };

  const bump = () => {
    clearTimeout(silence);
    silence = setTimeout(() => closeBoth(), 45_000);
  };

  socket.onopen = () => {
    bump();
    connectTimer = setTimeout(() => closeBoth(), 8_000);
    Deno.connect({ hostname: host, port })
      .then(async (connection) => {
        clearTimeout(connectTimer);
        if (closed) {
          connection.close();
          return;
        }
        database = connection;
        bump();
        for (const bytes of queued.splice(0)) send(bytes);
        const buffer = new Uint8Array(16 * 1024);
        while (!closed) {
          const read = await connection.read(buffer);
          if (read === null) break;
          bump();
          if (socket.readyState !== WebSocket.OPEN) break;
          socket.send(buffer.slice(0, read));
        }
        closeBoth();
      })
      .catch(() => {
        clearTimeout(connectTimer);
        closeBoth();
      });
  };

  socket.onmessage = (event) => {
    bump();
    send(new Uint8Array(event.data as ArrayBuffer));
  };
  socket.onerror = () => closeBoth();
  socket.onclose = () => closeBoth();
  return response;
});

async function writeAll(connection: Deno.Conn, bytes: Uint8Array) {
  let offset = 0;
  while (offset < bytes.length) {
    offset += await connection.write(bytes.subarray(offset));
  }
}

function authorized(request: Request, secret: string) {
  if (!secret) return false;
  const header = request.headers.get("x-bridge-secret") || "";
  const query = new URL(request.url).searchParams.get("k") || "";
  return safeEqual(header, secret) || safeEqual(query, secret);
}

function safeEqual(left: string, right: string) {
  if (!left || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}
