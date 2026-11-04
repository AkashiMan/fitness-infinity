import { Body, Controller, Get, Put } from "@nestjs/common";
import { IsHexColor } from "class-validator";
import { Public, Roles } from "./auth/auth.decorators";
import { PrismaService } from "./prisma";

class ThemeDto {
  @IsHexColor() bg!: string;
  @IsHexColor() surface!: string;
  @IsHexColor() text!: string;
  @IsHexColor() muted!: string;
  @IsHexColor() accent!: string;
  @IsHexColor() accentContrast!: string;
  @IsHexColor() success!: string;
  @IsHexColor() warning!: string;
  @IsHexColor() danger!: string;
}

@Controller("theme")
export class ThemeController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  get() {
    return this.prisma.gymTheme.findUniqueOrThrow({ where: { id: "default" } });
  }

  @Roles("admin")
  @Put()
  update(@Body() body: ThemeDto) {
    return this.prisma.gymTheme.update({
      where: { id: "default" },
      data: body,
    });
  }
}
