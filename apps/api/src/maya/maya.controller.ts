import { Body, Controller, Get, Headers, HttpCode, Param, Post, Req } from "@nestjs/common";
import { IsString } from "class-validator";
import type { Request } from "express";
import { CurrentUser, Public, Roles } from "../auth/auth.decorators";
import { AuthUser } from "../auth/auth.types";
import { clientAddress } from "./maya.rules";
import { MayaService } from "./maya.service";

class MayaPlanDto {
  @IsString() planId!: string;
}

@Controller()
export class MayaController {
  constructor(private readonly maya: MayaService) {}

  @Post("member/memberships/maya")
  @Roles("member", "admin")
  startMembership(
    @CurrentUser() user: AuthUser,
    @Body() body: MayaPlanDto,
    @Headers("origin") origin?: string,
  ) {
    return this.maya.startMembership(user.id, body.planId, origin);
  }

  @Post("member/appointments/:id/maya")
  @Roles("member", "admin")
  startSession(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Headers("origin") origin?: string,
  ) {
    return this.maya.startSession(user.id, id, origin);
  }

  @Get("member/maya/:reference")
  @Roles("member", "admin")
  status(@CurrentUser() user: AuthUser, @Param("reference") reference: string) {
    return this.maya.statusForMember(user.id, reference);
  }

  @Public()
  @Post("maya/webhook")
  @HttpCode(200)
  webhook(@Req() req: Request, @Body() body: unknown) {
    return this.maya.handleWebhook(clientAddress(req), body);
  }
}
