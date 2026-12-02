import { BadRequestException, Body, Controller, Get, Patch, Post, UnauthorizedException, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MinLength } from "class-validator";
import { memoryStorage } from "multer";
import { createClient } from "@supabase/supabase-js";
import { confirmPassword } from "./auth/confirm-password";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { createAdminClient } from "./supabase-admin";
import { AuthUser } from "./auth/auth.types";
import { PrismaService } from "./prisma";
import { StorageService } from "./storage";

const GOALS = ["Weight loss", "Muscle gain", "Endurance", "Maintenance"] as const;

class ProfileDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsIn(GOALS) goal?: string;
  @IsOptional() @IsString() specialization?: string;
  @IsOptional() @Matches(/^\d{2}:\d{2}$/) shiftStart?: string;
  @IsOptional() @Matches(/^\d{2}:\d{2}$/) shiftEnd?: string;
  @IsOptional() @IsString() bio?: string;
  @IsOptional() @IsBoolean() darkMode?: boolean;
}

class EmailDto {
  @IsEmail() email!: string;
  @IsString() currentPassword!: string;
}

class PasswordDto {
  @IsString() currentPassword!: string;
  @IsString() @MinLength(8) newPassword!: string;
}

@Controller()
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Get("me")
  async me(@CurrentUser() user: AuthUser) {
    let profile = await this.prisma.profile.findUnique({
      where: { id: user.id },
      include: { trainer: true },
    });
    if (!profile) {
      try {
        profile = await this.prisma.profile.create({
          data: {
            id: user.id,
            email: user.email.toLowerCase(),
            role: "member",
            fullName: user.fullName,
          },
          include: { trainer: true },
        });
      } catch {
        throw new UnauthorizedException("This login has no member profile");
      }
    }
    const trainer = profile.trainer as unknown as { paymentQrPath: string | null } | null;
    return {
      ...profile,
      avatarUrl: this.storage.profilePublicUrl(profile.avatarPath),
      trainer: trainer
        ? { ...profile.trainer, qrUrl: this.storage.getPublicUrl(trainer.paymentQrPath) }
        : null,
    };
  }

  @Patch("me")
  async update(@CurrentUser() user: AuthUser, @Body() body: ProfileDto) {
    const profile = await this.prisma.profile.update({
      where: { id: user.id },
      data: {
        fullName: body.fullName,
        phone: body.phone,
        address: body.address,
        goal: body.goal,
        darkMode: body.darkMode,
      },
      include: { trainer: true },
    });
    if (profile.trainer && (body.specialization !== undefined || body.shiftStart !== undefined || body.shiftEnd !== undefined || body.bio !== undefined)) {
      await (this.prisma.trainer.update.bind(this.prisma.trainer) as unknown as (args: object) => Promise<unknown>)({
        where: { id: profile.trainer.id },
        data: {
          specialization: body.specialization,
          shiftStart: body.shiftStart,
          shiftEnd: body.shiftEnd,
          bio: body.bio,
        },
      });
    }
    return this.me(user);
  }

  @Post("me/avatar")
  @Roles("member", "trainer")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  async avatar(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File) {
    if (user.role !== "member" && user.role !== "trainer") {
      throw new BadRequestException("Only members and trainers can upload a profile photo");
    }
    if (!file) throw new BadRequestException("Choose an image.");
    const current = await this.prisma.profile.findUnique({ where: { id: user.id } });
    const uploaded = await this.storage.uploadProfileImage(file, user.role, user.id);
    if (current?.avatarPath && current.avatarPath !== uploaded.path) {
      await this.storage.removeProfileImage(current.avatarPath);
    }
    await this.prisma.profile.update({
      where: { id: user.id },
      data: { avatarPath: uploaded.path },
    });
    return this.me(user);
  }

  @Patch("me/password")
  async password(@CurrentUser() user: AuthUser, @Body() body: PasswordDto) {
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !publishableKey) throw new UnauthorizedException("Auth is not configured");
    const client = createClient(url, publishableKey);
    const { error: signInError } = await client.auth.signInWithPassword({
      email: user.email,
      password: body.currentPassword,
    });
    if (signInError) throw new UnauthorizedException("Current password is incorrect");
    const { error } = await client.auth.updateUser({ password: body.newPassword });
    if (error) throw new UnauthorizedException(error.message);
    return { ok: true };
  }

  @Patch("me/email")
  async changeEmail(@CurrentUser() user: AuthUser, @Body() body: EmailDto) {
    await confirmPassword(user.email, body.currentPassword);
    const email = body.email.trim().toLowerCase();
    const admin = createAdminClient();
    const { error } = await admin.auth.admin.updateUserById(user.id, { email });
    if (error) throw new BadRequestException(error.message);
    return { ok: true, message: "The new email must be confirmed." };
  }
}
