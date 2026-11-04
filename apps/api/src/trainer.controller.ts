import { Body, Controller, Delete, Get, Param, Post } from "@nestjs/common";
import { IsString } from "class-validator";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { BookingService } from "./booking/booking.service";
import { PrismaService } from "./prisma";

class WindowDto {
  @IsString() startsAt!: string;
  @IsString() endsAt!: string;
}

@Controller("trainer")
@Roles("trainer", "admin")
export class TrainerController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
  ) {}

  private trainer(userId: string) {
    return this.prisma.trainer.findUniqueOrThrow({ where: { profileId: userId } });
  }

  @Get("overview")
  async overview(@CurrentUser() user: AuthUser) {
    const trainer = await this.trainer(user.id);
    const upcoming = await this.prisma.appointment.count({
      where: {
        trainerId: trainer.id,
        status: { in: ["paid", "approved"] },
        startsAt: { gte: new Date() },
      },
    });
    const pendingApproval = await this.prisma.appointment.count({
      where: { trainerId: trainer.id, status: "paid" },
    });
    return { trainer, upcoming, pendingApproval };
  }

  @Get("availability")
  async availability(@CurrentUser() user: AuthUser) {
    const trainer = await this.trainer(user.id);
    return this.prisma.trainerAvailability.findMany({
      where: { trainerId: trainer.id, endsAt: { gte: new Date() } },
      orderBy: { startsAt: "asc" },
    });
  }

  @Post("availability")
  async addWindow(@CurrentUser() user: AuthUser, @Body() body: WindowDto) {
    const trainer = await this.trainer(user.id);
    return this.prisma.trainerAvailability.create({
      data: {
        trainerId: trainer.id,
        startsAt: new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
      },
    });
  }

  @Delete("availability/:id")
  async removeWindow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const trainer = await this.trainer(user.id);
    return this.prisma.trainerAvailability.deleteMany({
      where: { id, trainerId: trainer.id },
    });
  }

  @Get("appointments")
  async appointments(@CurrentUser() user: AuthUser) {
    const trainer = await this.trainer(user.id);
    return this.prisma.appointment.findMany({
      where: { trainerId: trainer.id },
      include: { member: true, payment: { include: { refund: true } } },
      orderBy: { startsAt: "desc" },
    });
  }

  @Post("appointments/:id/approve")
  approve(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.approveByTrainer(user.id, id, true);
  }

  @Post("appointments/:id/reject")
  reject(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.approveByTrainer(user.id, id, false);
  }

  @Post("appointments/:id/complete")
  complete(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.complete(user.id, id);
  }

  @Post("appointments/:id/no-show")
  noShow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.markNoShow(user.id, id);
  }
}
