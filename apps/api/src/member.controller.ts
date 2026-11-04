import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { IsString } from "class-validator";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { BookingService } from "./booking/booking.service";
import { PrismaService } from "./prisma";
import { StorageService } from "./storage";

class BookDto {
  @IsString() trainerId!: string;
  @IsString() startsAt!: string;
}

class ReferenceDto {
  @IsString() reference!: string;
}

@Controller("member")
@Roles("member", "admin")
export class MemberController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly storage: StorageService,
  ) {}

  @Get("overview")
  async overview(@CurrentUser() user: AuthUser) {
    const [membership, announcements, settings] = await Promise.all([
      this.prisma.membership.findFirst({
        where: { memberId: user.id },
        orderBy: { endsAt: "desc" },
        include: { plan: true },
      }),
      this.prisma.announcement.findMany({
        where: { isPublished: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } }),
    ]);
    return {
      membership,
      announcements,
      sessionFeePhp: settings.sessionFeePhp,
      qrUrl: this.storage.getPublicUrl(settings.qrStoragePath),
      canBook: await this.booking.hasActiveMembership(user.id),
    };
  }

  @Get("trainers")
  trainers() {
    return this.prisma.trainer.findMany({
      where: { isActive: true },
      include: { profile: true },
      orderBy: { createdAt: "asc" },
    });
  }

  @Get("slots")
  slots(
    @Query("trainerId") trainerId: string,
    @Query("from") from: string,
    @Query("to") to: string,
  ) {
    return this.booking.listSlots(trainerId, new Date(from), new Date(to));
  }

  @Get("appointments")
  appointments(@CurrentUser() user: AuthUser) {
    return this.prisma.appointment.findMany({
      where: { memberId: user.id },
      include: { payment: { include: { refund: true } }, trainer: { include: { profile: true } } },
      orderBy: { startsAt: "desc" },
    });
  }

  @Post("appointments")
  book(@CurrentUser() user: AuthUser, @Body() body: BookDto) {
    return this.booking.book(user.id, body.trainerId, new Date(body.startsAt));
  }

  @Post("appointments/:id/reference")
  reference(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() body: ReferenceDto,
  ) {
    return this.booking.submitReference(user.id, id, body.reference);
  }

  @Post("appointments/:id/cancel")
  cancel(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.cancelByMember(user.id, id);
  }
}
