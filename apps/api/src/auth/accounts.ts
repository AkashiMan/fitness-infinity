import { randomBytes, randomUUID } from "crypto";
import { BadRequestException, ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma";
import { deliverTextEmail, rememberSink } from "../signup-code";
import { hashPassword, passwordMatches } from "./passwords";
import { ACCESS_SECONDS, hashToken, newRefreshToken, signAccess } from "./tokens";

type Accounts = PrismaService;

const EXPLICIT_ROLES = new Set(["admin", "member", "trainer", "super_admin"]);

function profileCanSignIn<T extends { role?: string | null }>(profile: T | null): profile is T {
  return Boolean(profile && profile.role && EXPLICIT_ROLES.has(profile.role));
}

function sessionBody(accessToken: string, refreshToken: string) {
  return { access_token: accessToken, refresh_token: refreshToken, expires_in: ACCESS_SECONDS };
}

async function issueSession(prisma: Accounts, account: { id: string; email: string; sessionVersion: number }) {
  let accessToken = "";
  try {
    accessToken = signAccess({ id: account.id, email: account.email, sessionVersion: account.sessionVersion });
  } catch {
    throw new UnauthorizedException("Server auth is not configured");
  }
  const refresh = newRefreshToken();
  await prisma.refreshToken.create({
    data: { accountId: account.id, tokenHash: refresh.tokenHash, expiresAt: refresh.expiresAt },
  });
  return sessionBody(accessToken, refresh.token);
}

export async function loginWithPassword(prisma: Accounts, email: string, password: string) {
  const normalized = email.trim().toLowerCase();
  const account = await prisma.loginAccount.findUnique({ where: { email: normalized } });
  if (!account) throw new UnauthorizedException("Invalid login credentials");
  const matches = await passwordMatches(password, account.passwordHash);
  if (!matches) throw new UnauthorizedException("Invalid login credentials");
  if (!account.emailConfirmedAt) throw new UnauthorizedException("Email not confirmed");
  const profile = await prisma.profile.findUnique({ where: { id: account.id } });
  if (!profileCanSignIn(profile)) {
    throw new UnauthorizedException("This account cannot sign in until a profile and role are assigned.");
  }
  if (profile.isActive === false) throw new ForbiddenException("Your account is deactivated. Contact the gym.");
  return issueSession(prisma, account);
}

export async function rotateRefreshToken(prisma: Accounts, refreshToken: string) {
  const tokenHash = hashToken(refreshToken || "");
  const row = await prisma.refreshToken.findUnique({ where: { tokenHash }, include: { account: true } });
  if (!row || row.expiresAt.getTime() <= Date.now()) {
    if (row) await prisma.refreshToken.delete({ where: { id: row.id } }).catch(() => undefined);
    throw new UnauthorizedException("Invalid or expired token");
  }
  const profile = await prisma.profile.findUnique({ where: { id: row.accountId } });
  if (!profileCanSignIn(profile)) {
    throw new UnauthorizedException("This account cannot sign in until a profile and role are assigned.");
  }
  if (profile.isActive === false) throw new ForbiddenException("Your account is deactivated. Contact the gym.");
  const next = newRefreshToken();
  let accessToken = "";
  try {
    accessToken = signAccess({
      id: row.account.id,
      email: row.account.email,
      sessionVersion: row.account.sessionVersion,
    });
  } catch {
    throw new UnauthorizedException("Server auth is not configured");
  }
  await prisma.$transaction([
    prisma.refreshToken.delete({ where: { id: row.id } }),
    prisma.refreshToken.create({
      data: { accountId: row.accountId, tokenHash: next.tokenHash, expiresAt: next.expiresAt },
    }),
  ]);
  return sessionBody(accessToken, next.token);
}

export async function logoutRefreshToken(prisma: Accounts, refreshToken: string) {
  if (!refreshToken) return { ok: true };
  await prisma.refreshToken.deleteMany({ where: { tokenHash: hashToken(refreshToken) } });
  return { ok: true };
}

export async function createMemberAccount(
  prisma: Accounts,
  input: { email: string; password: string; fullName: string },
) {
  const email = input.email.trim().toLowerCase();
  const id = randomUUID();
  const passwordHash = await hashPassword(input.password);
  try {
    await prisma.$transaction(async (tx) => {
      await tx.profile.create({
        data: { id, email, role: "member", fullName: input.fullName },
      });
      await tx.loginAccount.create({
        data: { id, email, passwordHash, emailConfirmedAt: new Date() },
      });
      await tx.pendingSignup.deleteMany({ where: { email } });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new BadRequestException("An account with this email already exists. Sign in instead.");
    }
    throw new BadRequestException("The account could not be created. Request a new code and try again.");
  }
  return id;
}

export async function changePassword(prisma: Accounts, userId: string, currentPassword: string, nextPassword: string) {
  if (nextPassword.length > 72) throw new UnauthorizedException("Password should be at most 72 characters.");
  const account = await prisma.loginAccount.findUnique({ where: { id: userId } });
  if (!account) throw new UnauthorizedException("Current password is incorrect");
  const matches = await passwordMatches(currentPassword, account.passwordHash);
  if (!matches) throw new UnauthorizedException("Current password is incorrect");
  const passwordHash = await hashPassword(nextPassword);
  await prisma.$transaction([
    prisma.loginAccount.update({
      where: { id: userId },
      data: { passwordHash, sessionVersion: { increment: 1 } },
    }),
    prisma.refreshToken.deleteMany({ where: { accountId: userId } }),
  ]);
  return { ok: true };
}

const EMAIL_CHANGE_MS = 24 * 60 * 60 * 1000;
const sunkEmailTokens = new Map<string, string>();

export function readSunkEmailToken(email: string) {
  return sunkEmailTokens.get(email.trim().toLowerCase()) || "";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[char] || char);
}

export async function changeLoginEmail(prisma: Accounts, userId: string, email: string) {
  const next = email.trim().toLowerCase();
  const account = await prisma.loginAccount.findUnique({ where: { id: userId } });
  if (!account) throw new BadRequestException("The confirmation email could not be sent, so the email was not changed.");
  if (next === account.email) return { ok: true, message: "The new email must be confirmed." };
  const taken = await prisma.loginAccount.findUnique({ where: { email: next } });
  if (taken && taken.id !== userId) {
    throw new BadRequestException("An account with this email already exists. Sign in instead.");
  }
  const profileTaken = await prisma.profile.findUnique({ where: { email: next } });
  if (profileTaken && profileTaken.id !== userId) {
    throw new BadRequestException("An account with this email already exists. Sign in instead.");
  }
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + EMAIL_CHANGE_MS);
  await prisma.loginAccount.update({
    where: { id: userId },
    data: { pendingEmail: next, emailChangeTokenHash: tokenHash, emailChangeExpiresAt: expiresAt },
  });
  const origin = (process.env.PUBLIC_API_ORIGIN || "http://127.0.0.1:3001").replace(/\/$/, "");
  const link = `${origin}/api/auth/confirm-email?token=${encodeURIComponent(token)}`;
  try {
    const sent = await deliverTextEmail(
      next,
      "Confirm your Fitness Infinity email",
      `Confirm this email address for your Fitness Infinity account.\n\n${link}\n\nThe link expires in 24 hours. Until you open it, your sign-in email stays the same.`,
    );
    if (sent === "sink") {
      sunkEmailTokens.set(next, token);
      rememberSink("email", next, token);
    }
  } catch (error) {
    await prisma.loginAccount.update({
      where: { id: userId },
      data: { pendingEmail: null, emailChangeTokenHash: null, emailChangeExpiresAt: null },
    });
    throw error;
  }
  return { ok: true, message: "The new email must be confirmed." };
}

export async function confirmEmailChange(prisma: Accounts, token: string) {
  const fail = `<!doctype html><html><body><p>That confirmation link is wrong or expired.</p></body></html>`;
  const tokenHash = hashToken(token || "");
  const account = token ? await prisma.loginAccount.findUnique({ where: { emailChangeTokenHash: tokenHash } }) : null;
  if (!account?.pendingEmail || !account.emailChangeExpiresAt || account.emailChangeExpiresAt.getTime() <= Date.now()) {
    return { ok: false, html: fail };
  }
  const next = account.pendingEmail;
  const taken = await prisma.loginAccount.findUnique({ where: { email: next } });
  if (taken && taken.id !== account.id) return { ok: false, html: fail };
  const profileTaken = await prisma.profile.findUnique({ where: { email: next } });
  if (profileTaken && profileTaken.id !== account.id) return { ok: false, html: fail };
  await prisma.$transaction([
    prisma.profile.update({ where: { id: account.id }, data: { email: next } }),
    prisma.loginAccount.update({
      where: { id: account.id },
      data: {
        email: next,
        emailConfirmedAt: account.emailConfirmedAt ?? new Date(),
        pendingEmail: null,
        emailChangeTokenHash: null,
        emailChangeExpiresAt: null,
      },
    }),
  ]);
  sunkEmailTokens.delete(next);
  const shown = escapeHtml(next);
  return {
    ok: true,
    html: `<!doctype html><html><body><p>Your email is confirmed. Sign in with ${shown}.</p></body></html>`,
  };
}
