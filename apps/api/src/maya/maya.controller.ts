import { Body, Controller, HttpCode, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "../auth/auth.decorators";
import { clientAddress } from "./maya.rules";
import { MayaService } from "./maya.service";

@Controller()
export class MayaController {
  constructor(private readonly maya: MayaService) {}

  @Public()
  @Post("maya/webhook")
  @HttpCode(200)
  webhook(@Req() req: Request, @Body() body: unknown) {
    return this.maya.handleWebhook(clientAddress(req), body);
  }
}
