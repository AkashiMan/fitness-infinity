import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from "crypto";
import { BadRequestException } from "@nestjs/common";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@supabase/server/core";
import { connect as netConnect, Socket } from "net";
import { connect as tlsConnect, TLSSocket } from "tls";
import { PrismaService } from "./prisma";

const CODE_TTL_MS = 10 * 60 * 1000;
let knownDigits: number | null = null;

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

function randomPassword() {
  return `Aa1${randomBytes(24).toString("base64url")}`;
}

function cleanMailError(message?: string) {
  const text = message || "";
  if (/invalid/i.test(text)) return "Enter a valid email address. The account was not created.";
  if (/not authorized|rate limit|too many|over_email_send_rate_limit/i.test(text)) {
    return "This email cannot receive the confirmation code right now. The account was not created.";
  }
  return "The confirmation email could not be sent, so the account was not created.";
}

async function removeLogin(prisma: PrismaService, userId: string) {
  await prisma.profile.deleteMany({ where: { id: userId } });
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error && !/not found/i.test(error.message || "")) {
    throw new BadRequestException("The confirmation email could not be sent, so the account was not created.");
  }
}

export async function assertLoginGone(prisma: PrismaService, email: string) {
  const rows = await prisma.$queryRawUnsafe<Array<{ auth_n: number; profile_n: number }>>(
    `SELECT (SELECT count(*)::int FROM auth.users WHERE lower(email) = $1) AS auth_n,
            (SELECT count(*)::int FROM public.profiles WHERE lower(email) = $1) AS profile_n`,
    email,
  );
  const authCount = Number(rows[0]?.auth_n ?? 0);
  const profileCount = Number(rows[0]?.profile_n ?? 0);
  if (authCount > 0 || profileCount > 0) {
    throw new BadRequestException("The confirmation email could not be sent, so the account was not created.");
  }
}

async function otpDigits(admin: SupabaseClient, prisma: PrismaService, email: string) {
  if (knownDigits) return knownDigits;
  const link = await admin.auth.admin.generateLink({
    type: "signup",
    email,
    password: randomPassword(),
  });
  const userId = link.data.user?.id || "";
  try {
    const length = link.data.properties?.email_otp?.length || 0;
    if (link.error || length < 6) throw new BadRequestException(cleanMailError(link.error?.message));
    knownDigits = length;
    return length;
  } finally {
    if (userId) await removeLogin(prisma, userId);
  }
}

async function readReauthHash(prisma: PrismaService, userId: string) {
  const userRows = await prisma.$queryRawUnsafe<Array<{ token: string | null }>>(
    "SELECT reauthentication_token AS token FROM auth.users WHERE id = $1::uuid",
    userId,
  );
  if (userRows[0]?.token) return userRows[0].token;
  const tokenRows = await prisma.$queryRawUnsafe<Array<{ token: string }>>(
    "SELECT token_hash AS token FROM auth.one_time_tokens WHERE user_id = $1::uuid ORDER BY created_at DESC LIMIT 1",
    userId,
  );
  return tokenRows[0]?.token || "";
}

async function issueViaSupabase(prisma: PrismaService, email: string): Promise<IssuedCode> {
  const url = process.env.SUPABASE_URL || "";
  const publishable = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  if (!url || !publishable) {
    throw new BadRequestException("The confirmation email could not be sent, so the account was not created.");
  }
  const admin = createAdminClient();
  const digits = await otpDigits(admin, prisma, email);
  const password = randomPassword();
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const userId = created.data.user?.id || "";
  if (created.error || !userId) throw new BadRequestException(cleanMailError(created.error?.message));
  try {
    const client = createClient(url, publishable, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signed = await client.auth.signInWithPassword({ email, password });
    if (signed.error) throw new BadRequestException(cleanMailError(signed.error.message));
    const sent = await client.auth.reauthenticate();
    if (sent.error) throw new BadRequestException(cleanMailError(sent.error.message));
    const hash = await readReauthHash(prisma, userId);
    if (!hash) throw new BadRequestException("The confirmation email could not be sent, so the account was not created.");
    return { hash, salt: "", verifier: "sha224", digits, expiresAt: expiresAt() };
  } finally {
    await removeLogin(prisma, userId);
  }
}

function smtpMessage(from: string, to: string, code: string) {
  const lines = [
    `From: Fitness Infinity <${from}>`,
    `To: ${to}`,
    `Subject: Your Fitness Infinity code is ${code}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    `Your Fitness Infinity confirmation code is ${code}.`,
    "",
    "It expires in 10 minutes. Enter it on the registration page to create your account.",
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

async function sendSmtp(to: string, code: string) {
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
    socket.write(smtpMessage(from, to, code));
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
    await sendSmtp(email, code);
    const hashed = hashScrypt(code);
    return { hash: hashed.hash, salt: hashed.salt, verifier: "scrypt", digits: 6, expiresAt: expiresAt() };
  }
  return issueViaSupabase(prisma, email);
}
