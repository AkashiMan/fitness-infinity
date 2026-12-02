import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "crypto";
import { readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { BadRequestException } from "@nestjs/common";
import { connect as netConnect, Socket } from "net";
import { connect as tlsConnect, TLSSocket } from "tls";
import { PrismaService } from "./prisma";

const CODE_TTL_MS = 10 * 60 * 1000;
const sunkCodes = new Map<string, string>();

export type IssuedCode = {
  hash: string;
  salt: string;
  verifier: "scrypt" | "sha224";
  digits: number;
  expiresAt: Date;
};

export function hashScrypt(code: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(code, salt, 32).toString("hex");
  return { hash, salt };
}

export function scryptMatches(code: string, hash: string, salt: string) {
  const next = scryptSync(code, salt, 32);
  const prev = Buffer.from(hash, "hex");
  return prev.length === next.length && timingSafeEqual(prev, next);
}

export function sha224Code(email: string, code: string) {
  return createHash("sha224").update(`${email.toLowerCase()}${code}`).digest("hex");
}

function expiresAt() {
  return new Date(Date.now() + CODE_TTL_MS);
}

export function sinkFile() {
  return process.env.SIGNUP_SINK_FILE || join(tmpdir(), "fi-signup-sink.json");
}

export function rememberSink(kind: string, email: string, secret: string) {
  if (process.env.SIGNUP_CODE_SINK !== "memory") return;
  const file = sinkFile();
  let data: Record<string, string> = {};
  try {
    data = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
  } catch {
    data = {};
  }
  data[`${kind}:${email.toLowerCase()}`] = secret;
  writeFileSync(file, JSON.stringify(data));
}

export function readSunkSignupCode(email: string) {
  return sunkCodes.get(email.toLowerCase()) || "";
}

export async function assertLoginGone(prisma: PrismaService, email: string) {
  const normalized = email.trim().toLowerCase();
  const profileCount = await prisma.profile.count({ where: { email: normalized } });
  const loginCount = await prisma.loginAccount.count({ where: { email: normalized } });
  if (loginCount > 0 || profileCount > 0) {
    throw new BadRequestException("The confirmation email could not be sent, so the account was not created.");
  }
}

function smtpMessage(from: string, to: string, subject: string, body: string) {
  const lines = [
    `From: Fitness Infinity <${from}>`,
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    body,
    "",
  ];
  return `${lines.join("\r\n").replace(/^\./gm, "..")}\r\n.\r\n`;
}

function readSmtp(socket: Socket) {
  let buffer = "";
  const lines: string[] = [];
  const waiters: Array<(line: string) => void> = [];
  socket.on("data", (chunk: Buffer) => {
    buffer += chunk.toString("utf8");
    let end = buffer.indexOf("\n");
    while (end >= 0) {
      const line = buffer.slice(0, end).replace(/\r$/, "");
      buffer = buffer.slice(end + 1);
      if (!/^\d{3}-/.test(line)) {
        const waiter = waiters.shift();
        if (waiter) waiter(line);
        else lines.push(line);
      }
      end = buffer.indexOf("\n");
    }
  });
  return {
    socket,
    next() {
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("timeout")), 15000);
        const done = (line: string) => {
          clearTimeout(timer);
          resolve(line);
        };
        if (lines.length) done(lines.shift() || "");
        else waiters.push(done);
      });
    },
  };
}

async function smtpExpect(reader: ReturnType<typeof readSmtp>, ok: number) {
  const line = await reader.next();
  if (!line.startsWith(String(ok))) throw new Error("smtp");
}

async function smtpCommand(reader: ReturnType<typeof readSmtp>, text: string, ok: number) {
  reader.socket.write(`${text}\r\n`);
  await smtpExpect(reader, ok);
}

async function sendSmtp(to: string, subject: string, body: string) {
  const host = process.env.SMTP_HOST || "";
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";
  const from = process.env.SMTP_FROM || user;
  const port = Number(process.env.SMTP_PORT || 587);
  const implicitTls = process.env.SMTP_SECURE === "true" || port === 465;
  let socket: Socket = implicitTls
    ? tlsConnect({ host, port, servername: host })
    : netConnect({ host, port });
  socket.setTimeout(15000);
  socket.on("error", () => undefined);
  let reader = readSmtp(socket);
  try {
    await smtpExpect(reader, 220);
    await smtpCommand(reader, "EHLO fitness-infinity", 250);
    if (!implicitTls) {
      await smtpCommand(reader, "STARTTLS", 220);
      socket.removeAllListeners("data");
      const upgraded: TLSSocket = tlsConnect({ socket, servername: host });
      await new Promise<void>((resolve, reject) => {
        upgraded.once("secureConnect", () => resolve());
        upgraded.once("error", reject);
      });
      upgraded.setTimeout(15000);
      upgraded.on("error", () => undefined);
      socket = upgraded;
      reader = readSmtp(upgraded);
      await smtpCommand(reader, "EHLO fitness-infinity", 250);
    }
    await smtpCommand(reader, "AUTH LOGIN", 334);
    await smtpCommand(reader, Buffer.from(user).toString("base64"), 334);
    await smtpCommand(reader, Buffer.from(pass).toString("base64"), 235);
    await smtpCommand(reader, `MAIL FROM:<${from}>`, 250);
    await smtpCommand(reader, `RCPT TO:<${to}>`, 250);
    await smtpCommand(reader, "DATA", 354);
    socket.write(smtpMessage(from, to, subject, body));
    const accepted = await reader.next();
    if (!accepted.startsWith("250")) throw new Error("smtp");
    socket.write("QUIT\r\n");
    socket.end();
  } catch {
    socket.destroy();
    throw new BadRequestException("The confirmation email could not be sent, so the account was not created.");
  }
}

export async function issueSignupCode(prisma: PrismaService, email: string): Promise<IssuedCode> {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await sendSmtp(
      email,
      `Your Fitness Infinity code is ${code}`,
      `Your Fitness Infinity confirmation code is ${code}.\n\nIt expires in 10 minutes. Enter it on the registration page to create your account.`,
    );
    const hashed = hashScrypt(code);
    return { hash: hashed.hash, salt: hashed.salt, verifier: "scrypt", digits: 6, expiresAt: expiresAt() };
  }
  if (process.env.SIGNUP_CODE_SINK === "memory") {
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    sunkCodes.set(email.toLowerCase(), code);
    rememberSink("signup", email, code);
    const hashed = hashScrypt(code);
    return { hash: hashed.hash, salt: hashed.salt, verifier: "scrypt", digits: 6, expiresAt: expiresAt() };
  }
  throw new BadRequestException("The confirmation email could not be sent, so the account was not created.");
}

export async function deliverTextEmail(to: string, subject: string, body: string) {
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      await sendSmtp(to, subject, body);
    } catch {
      throw new BadRequestException("The confirmation email could not be sent, so the email was not changed.");
    }
    return "smtp" as const;
  }
  if (process.env.SIGNUP_CODE_SINK === "memory") return "sink" as const;
  throw new BadRequestException("The confirmation email could not be sent, so the email was not changed.");
}
