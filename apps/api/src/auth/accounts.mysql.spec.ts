import { createHash, randomUUID } from "crypto";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { changePassword, createMemberAccount, loginWithPassword, logoutRefreshToken, rotateRefreshToken } from "./accounts";
import { hashPassword } from "./passwords";
import { readAccess } from "./tokens";
import { fileTicketValid, StorageService } from "../storage";
import { issueSignupCode, readSunkSignupCode, scryptMatches } from "../signup-code";
import type { PrismaService } from "../prisma";

const databaseUrl = process.env.MYSQL_DATABASE_URL || "";
const describeMysql = databaseUrl ? describe : describe.skip;

describeMysql("mysql login and files", () => {
  const prisma = new PrismaClient({ adapter: new PrismaMariaDb(databaseUrl) }) as unknown as PrismaService;
  const created: string[] = [];
  const password = "Local-member-1";

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "local-test-secret";
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.pendingSignup.deleteMany({ where: { email: { endsWith: "@local.test" } } });
    if (created.length) {
      await prisma.profile.deleteMany({ where: { id: { in: created } } });
    }
    await prisma.storedFile.deleteMany({ where: { path: { startsWith: "test/" } } });
    await prisma.$disconnect();
  });

  async function member(email: string, active = true, confirmed = true) {
    const id = randomUUID();
    created.push(id);
    await prisma.profile.create({
      data: { id, email, role: "member", fullName: "Test Member", isActive: active },
    });
    await prisma.loginAccount.create({
      data: {
        id,
        email,
        passwordHash: await hashPassword(password),
        emailConfirmedAt: confirmed ? new Date() : null,
      },
    });
    return id;
  }

  it("signs in, rotates a refresh token once, and rejects the used token", async () => {
    const email = `member-${randomUUID()}@local.test`;
    await member(email);
    const first = await loginWithPassword(prisma, email, password);
    const claims = readAccess(first.access_token);
    expect(claims?.email).toBe(email);
    const second = await rotateRefreshToken(prisma, first.refresh_token);
    expect(second.refresh_token).not.toBe(first.refresh_token);
    await expect(rotateRefreshToken(prisma, first.refresh_token)).rejects.toThrow(/invalid or expired/i);
    await logoutRefreshToken(prisma, second.refresh_token);
    await expect(rotateRefreshToken(prisma, second.refresh_token)).rejects.toThrow(/invalid or expired/i);
  });

  it("rejects a wrong password and a deactivated account", async () => {
    const email = `closed-${randomUUID()}@local.test`;
    await member(email, false);
    await expect(loginWithPassword(prisma, email, "wrong-password")).rejects.toThrow(/invalid login/i);
    await expect(loginWithPassword(prisma, email, password)).rejects.toThrow(/deactivated/i);
  });

  it("keeps an unconfirmed account from signing in", async () => {
    const email = `pending-${randomUUID()}@local.test`;
    await member(email, true, false);
    await expect(loginWithPassword(prisma, email, password)).rejects.toThrow(/email not confirmed/i);
  });

  it("invalidates refresh tokens after a password change", async () => {
    const email = `reset-${randomUUID()}@local.test`;
    const id = await member(email);
    const session = await loginWithPassword(prisma, email, password);
    await changePassword(prisma, id, password, "Local-member-2");
    await expect(rotateRefreshToken(prisma, session.refresh_token)).rejects.toThrow(/invalid or expired/i);
    const next = await loginWithPassword(prisma, email, "Local-member-2");
    expect(readAccess(next.access_token)?.sv).toBe(1);
  });

  it("creates a member from a signup code and signs in with that password", async () => {
    process.env.SIGNUP_CODE_SINK = "memory";
    const email = `signup-${randomUUID()}@local.test`;
    const issued = await issueSignupCode(prisma, email);
    const code = readSunkSignupCode(email);
    expect(code).toMatch(/^\d{6}$/);
    expect(scryptMatches(code, issued.hash, issued.salt)).toBe(true);
    await prisma.pendingSignup.create({
      data: {
        email,
        fullName: "New Member",
        codeHash: issued.hash,
        codeSalt: issued.salt,
        verifier: issued.verifier,
        expiresAt: issued.expiresAt,
      },
    });
    const id = await createMemberAccount(prisma, { email, password, fullName: "New Member" });
    created.push(id);
    const pending = await prisma.pendingSignup.findUnique({ where: { email } });
    expect(pending).toBeNull();
    const session = await loginWithPassword(prisma, email, password);
    expect(readAccess(session.access_token)?.sub).toBe(id);
  });

  it("replaces one stored object and serves a certificate only with its ticket", async () => {
    const storage = new StorageService(prisma);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const file = { buffer: png, size: png.length, mimetype: "image/png", originalname: "photo.png" } as Express.Multer.File;
    const first = await storage.uploadSiteImage(file);
    const profileId = randomUUID();
    const again = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9]);
    const photo = await storage.uploadProfileImage(
      { buffer: again, size: again.length, mimetype: "image/png", originalname: "a.png" } as Express.Multer.File,
      "member",
      profileId,
    );
    const certificate = await storage.uploadCertificate(file);
    const url = await storage.certificateSignedUrl(certificate.path);
    const ticket = new URL(url, "http://local").searchParams.get("ticket") || "";
    expect(fileTicketValid("trainer-certificates", certificate.path, ticket)).toBe(true);
    expect(fileTicketValid("trainer-certificates", certificate.path, "1.bad")).toBe(false);
    const row = await prisma.storedFile.findUnique({ where: { bucket_path: { bucket: "site-images", path: first.path } } });
    expect(row?.sha256).toBe(createHash("sha256").update(png).digest("hex"));
    expect(row?.byteLength).toBe(png.length);
    await storage.removeCertificate(certificate.path);
    await storage.removeSiteImage(first.path);
    await storage.removeProfileImage(photo.path);
    await expect(storage.certificateSignedUrl(certificate.path)).rejects.toThrow(/could not be opened/i);
  });
});
