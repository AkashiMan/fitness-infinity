import { Body, Controller, Get, Post, Query, Res } from "@nestjs/common";
import { IsEmail, IsString, MinLength } from "class-validator";
import type { Response } from "express";
import { PrismaService } from "../prisma";
import { confirmEmailChange, loginWithPassword, logoutRefreshToken, rotateRefreshToken } from "./accounts";
import { Public } from "./auth.decorators";

class LoginDto {
  @IsEmail() email!: string;
  @IsString() @MinLength(1) password!: string;
}

class RefreshDto {
  @IsString() @MinLength(20) refreshToken!: string;
}

@Public()
@Controller("auth")
export class AuthController {
  constructor(private readonly prisma: PrismaService) {}

  @Post("login")
  login(@Body() body: LoginDto) {
    return loginWithPassword(this.prisma, body.email, body.password);
  }

  @Post("refresh")
  refresh(@Body() body: RefreshDto) {
    return rotateRefreshToken(this.prisma, body.refreshToken);
  }

  @Post("logout")
  logout(@Body() body: RefreshDto) {
    return logoutRefreshToken(this.prisma, body.refreshToken);
  }

  @Get("confirm-email")
  async confirmEmail(@Query("token") token: string, @Res() res: Response) {
    const page = await confirmEmailChange(this.prisma, token || "");
    res.status(page.ok ? 200 : 400).type("html").send(page.html);
  }
}
