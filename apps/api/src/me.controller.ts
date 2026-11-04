import { Body, Controller, Get, Patch, UnauthorizedException } from "@nestjs/common";
import { IsOptional, IsString, MinLength } from "class-validator";
import { createClient } from "@supabase/supabase-js";
import { CurrentUser } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { PrismaService } from "./prisma";

class ProfileDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() address?: string;
}

class PasswordDto {
  @IsString() currentPassword!: string;
  @IsString() @MinLength(8) newPassword!: string;
}

@Controller()
export class MeController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("me")
  async me(@CurrentUser() user: AuthUser) {
    const profile = await this.prisma.profile.findUniqueOrThrow({
      where: { id: user.id },
      include: { trainer: true },
    });
    return profile;
  }

  @Patch("me")
  update(@CurrentUser() user: AuthUser, @Body() body: ProfileDto) {
    return this.prisma.profile.update({
      where: { id: user.id },
      data: {
        fullName: body.fullName,
        phone: body.phone,
        address: body.address,
      },
    });
  }

  @Patch("me/password")
  async password(@CurrentUser() user: AuthUser, @Body() body: PasswordDto) {
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const anon = process.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !anon) throw new UnauthorizedException("Auth is not configured");
    const client = createClient(url, anon);
    const { error: signInError } = await client.auth.signInWithPassword({
      email: user.email,
      password: body.currentPassword,
    });
    if (signInError) throw new UnauthorizedException("Current password is incorrect");
    const { error } = await client.auth.updateUser({ password: body.newPassword });
    if (error) throw new UnauthorizedException(error.message);
    return { ok: true };
  }
}
