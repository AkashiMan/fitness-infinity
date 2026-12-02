import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from "@nestjs/common";
import { IsString, MaxLength, MinLength } from "class-validator";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import { AuthUser } from "../auth/auth.types";
import { MessagesService } from "./messages.service";

class MessageDto {
  @IsString() @MinLength(1) @MaxLength(1000) body!: string;
}

@Controller("messages")
@Roles("member", "trainer")
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get("people")
  people(@CurrentUser() user: AuthUser) {
    return this.messages.people(user);
  }

  @Get()
  threads(@CurrentUser() user: AuthUser) {
    return this.messages.threads(user);
  }

  @Get(":userId")
  thread(@CurrentUser() user: AuthUser, @Param("userId", ParseUUIDPipe) userId: string) {
    return this.messages.thread(user, userId);
  }

  @Post(":userId")
  send(@CurrentUser() user: AuthUser, @Param("userId", ParseUUIDPipe) userId: string, @Body() body: MessageDto) {
    return this.messages.send(user, userId, body.body);
  }
}
