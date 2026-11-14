import { BadRequestException, Body, Controller, Post, Req } from "@nestjs/common";
import { IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import type { Request } from "express";
import { createAdminClient } from "@supabase/server/core";
import { Public } from "./auth/auth.decorators";
import { PrismaService } from "./prisma";
import { assertLoginGone, issueSignupCode, scryptMatches, sha224Code } from "./signup-code";

class StartDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(1) @MaxLength(80) fullName!: string;
  @IsString() @MinLength(8) @MaxLength(72) password!: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}

const HOUR_MS = 60 * 60 * 1000;
const startHits = new Map<string, number[]>();

function clientAddress(req: Request) {
  // req.ip includes X-Forwarded-For only after Express trust proxy is enabled.
  if (req.app.get("trust proxy")) return req.ip || req.socket?.remoteAddress || "unknown";
  return req.socket?.remoteAddress || "unknown";
}

function overLimit(key: string) {
  const now = Date.now();
  const recent = (startHits.get(key) || []).filter((at) => now - at < HOUR_MS);
  if (recent.length >= 5) {
    startHits.set(key, recent);
    return true;
  }
  recent.push(now);
  startHits.set(key, recent);
  return false;
}

class ResendDto {
  @IsEmail() email!: string;
}

class ConfirmDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(8) @MaxLength(72) password!: string;
  @IsString() @Matches(/^\d{6,8}$/) code!: string;
}

@Public()
@Controller("register")
export class RegisterController {
  constructor(private readonly prisma: PrismaService) {}

  @Post("start")
  async start(@Body() body: StartDto, @Req() req: Request) {
    const email = body.email.trim().toLowerCase();
    const ip = clientAddress(req);
    if (overLimit(`ip:${ip}`) || overLimit(`email:${email}`)) {
      throw new BadRequestException("Too many registration attempts. Try again in an hour.");
    }
    if (body.website?.trim()) return { ok: true, digits: 6 };
    const fullName = body.fullName.trim();
    if (!fullName) throw new BadRequestException("Enter your full name.");
    await this.ensureAvailable(email);
    const issued = await issueSignupCode(this.prisma, email);
    await assertLoginGone(this.prisma, email);
    const sentAt = new Date();
    await this.prisma.pendingSignup.upsert({
      where: { email },
      create: {
        email,
        fullName,
        codeHash: issued.hash,
        codeSalt: issued.salt,
        verifier: issued.verifier,
        expiresAt: issued.expiresAt,
        attempts: 0,
        sentAt,
      },
      update: {
        fullName,
        codeHash: issued.hash,
        codeSalt: issued.salt,
        verifier: issued.verifier,
        expiresAt: issued.expiresAt,
        attempts: 0,
        sentAt,
      },
    });
    return { ok: true, digits: issued.digits };
  }

  @Post("resend")
  async resend(@Body() body: ResendDto) {
    const email = body.email.trim().toLowerCase();
    const row = await this.prisma.pendingSignup.findUnique({ where: { email } });
    if (!row) throw new BadRequestException("Register again to get a new code.");
    if (Date.now() - row.sentAt.getTime() < 20_000) {
      throw new BadRequestException("Wait a few seconds before sending another code.");
    }
    const issued = await issueSignupCode(this.prisma, email);
    await assertLoginGone(this.prisma, email);
    await this.prisma.pendingSignup.update({
      where: { email },
      data: {
        codeHash: issued.hash,
        codeSalt: issued.salt,
        verifier: issued.verifier,
        expiresAt: issued.expiresAt,
        attempts: 0,
        sentAt: new Date(),
      },
    });
    return { ok: true, digits: issued.digits };
  }

  @Post("confirm")
  async confirm(@Body() body: ConfirmDto) {
    const email = body.email.trim().toLowerCase();
    const code = body.code.trim();
    const row = await this.prisma.pendingSignup.findUnique({ where: { email } });
    if (!row || row.expiresAt.getTime() <= Date.now() || row.attempts >= 5) {
      throw new BadRequestException("That code is wrong or expired. Check the email and try again.");
    }
    const matches = row.verifier === "sha224"
      ? sha224Code(email, code) === row.codeHash
      : code.length === 6 && scryptMatches(code, row.codeHash, row.codeSalt);
    if (!matches) {
      await this.prisma.pendingSignup.update({
        where: { email },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException("That code is wrong or expired. Check the email and try again.");
    }
    try {
      await this.ensureAvailable(email);
    } catch (error) {
      await this.prisma.pendingSignup.deleteMany({ where: { email } });
      throw error;
    }
    let admin;
    try {
      admin = createAdminClient();
    } catch {
      throw new BadRequestException("The account could not be created. Request a new code and try again.");
    }
    const created = await admin.auth.admin.createUser({
      email,
      password: body.password,
      email_confirm: true,
      user_metadata: { full_name: row.fullName },
    });
    if (created.error || !created.data.user) {
      const message = created.error?.message || "";
      throw new BadRequestException(
        /already|registered|exists/i.test(message)
          ? "An account with this email already exists. Sign in instead."
          : /password/i.test(message)
            ? "Choose a stronger password. The code is still valid, so you can confirm again."
            : "The account could not be created. Request a new code and try again.",
      );
    }
    const userId = created.data.user.id;
    const profile = await this.prisma.profile.findUnique({ where: { id: userId } });
    if (!profile) {
      await this.prisma.profile.create({
        data: { id: userId, email, role: "member", fullName: row.fullName },
      });
    }
    await this.prisma.pendingSignup.deleteMany({ where: { email } });
    return { ok: true };
  }

  private async ensureAvailable(email: string) {
    const profile = await this.prisma.profile.findUnique({ where: { email } });
    if (profile) throw new BadRequestException("An account with this email already exists. Sign in instead.");
    const rows = await this.prisma.$queryRawUnsafe<Array<{ id: string }>>(
      "SELECT id FROM auth.users WHERE lower(email) = $1 LIMIT 1",
      email,
    );
    if (rows.length) throw new BadRequestException("An account with this email already exists. Sign in instead.");
  }
}
