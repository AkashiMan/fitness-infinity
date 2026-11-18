import { Controller, Get } from "@nestjs/common";
import net from "node:net";
import { Public } from "./auth/auth.decorators";
import { databaseSettings, PrismaService } from "./prisma";

type Probe = {
  ok: boolean;
  code: string | null;
  syscall: string | null;
  detail?: string;
};

@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async health() {
    const target = databaseSettings();
    const bridge = Boolean(process.env.PG_BRIDGE_URL && process.env.BRIDGE_SECRET);
    const socket = target.host && target.port
      ? await probeSocket(target.host, target.port)
      : { ok: false, code: "MISSING_URL", syscall: null };
    let query: Probe = { ok: false, code: null, syscall: null };
    if (socket.ok || bridge) {
      try {
        await this.prisma.$queryRawUnsafe("SELECT 1");
        query = { ok: true, code: null, syscall: null };
      } catch (error) {
        const cause = (error as { cause?: NodeJS.ErrnoException }).cause;
        const source = cause && typeof cause === "object" ? cause : (error as NodeJS.ErrnoException);
        query = {
          ok: false,
          code: source.code ?? (error as NodeJS.ErrnoException).code ?? null,
          syscall: source.syscall ?? null,
          detail: safeDetail(error),
        };
      }
    }
    return {
      ok: true,
      database: {
        source: target.source,
        host: target.host,
        port: target.port,
        bridge,
        socket,
        query,
      },
    };
  }
}

function safeDetail(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://redacted").slice(0, 180);
}

function probeSocket(host: string, port: number): Promise<Probe> {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = (result: Probe) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(8000);
    socket.once("connect", () => finish({ ok: true, code: null, syscall: null }));
    socket.once("timeout", () => finish({ ok: false, code: "ETIMEDOUT", syscall: "connect" }));
    socket.once("error", (error: NodeJS.ErrnoException) => finish({ ok: false, code: error.code ?? null, syscall: error.syscall ?? null }));
  });
}
