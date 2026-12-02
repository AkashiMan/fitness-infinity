import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Post, Query, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Type } from "class-transformer";
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, Max, Min, ValidateNested } from "class-validator";
import { memoryStorage } from "multer";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { trainerSharePhp } from "./booking/cancellation";
import { BookingService, membershipStanding } from "./booking/booking.service";
import { blockedSlots, PrismaService, weeklyHours as weeklyHourRows } from "./prisma";
import { StorageService } from "./storage";
import { duplicateMarks } from "./payments/proof";

class WeeklyDayDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @IsBoolean()
  enabled!: boolean;

  @Matches(/^\d{2}:\d{2}$/)
  startTime!: string;

  @Matches(/^\d{2}:\d{2}$/)
  endTime!: string;
}

class WeeklyHoursDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WeeklyDayDto)
  days!: WeeklyDayDto[];
}

class DayBlockDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;
}

class WindowDto {
  @IsString()
  startsAt!: string;

  @IsString()
  endsAt!: string;
}

class BlockDto {
  @IsString()
  startsAt!: string;
}

class ReviewDto {
  @IsBoolean()
  approve!: boolean;

  @IsOptional()
  @IsString()
  reason?: string;
}

@Controller("trainer")
@Roles("trainer", "admin")
export class TrainerController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly storage: StorageService,
  ) {}

  private trainer(userId: string) {
    return this.prisma.trainer.findUniqueOrThrow({ where: { profileId: userId } });
  }

  private async account(userId: string) {
    const row = await this.trainer(userId);
    return row as unknown as {
      id: string;
      shiftStart: string;
      shiftEnd: string;
      paymentQrPath: string | null;
    };
  }

  @Get("announcements")
  announcements() {
    return this.prisma.announcement.findMany({
      where: { isPublished: true },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, title: true, body: true, createdAt: true },
    });
  }

  @Get("overview")
  async overview(@CurrentUser() user: AuthUser) {
    const trainer = await this.account(user.id);
    const upcoming = await this.prisma.appointment.count({
      where: {
        trainerId: trainer.id,
        status: { in: ["paid", "approved"] },
        startsAt: { gte: new Date() },
      },
    });
    const pendingApproval = await this.prisma.appointment.count({
      where: { trainerId: trainer.id, status: "verifying" },
    });
    return {
      trainer: { ...trainer, qrUrl: this.storage.getPublicUrl(trainer.paymentQrPath) },
      upcoming,
      pendingApproval,
    };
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

  @Get("weekly-hours")
  async weeklyHours(@CurrentUser() user: AuthUser) {
    const trainer = await this.account(user.id);
    const days = await weeklyHourRows(this.prisma).findMany({
      where: { trainerId: trainer.id },
      orderBy: { weekday: "asc" },
    });
    const now = new Date();
    const slots = await this.booking.listSlots(trainer.id, now, new Date(now.getTime() + 28 * 24 * 60 * 60 * 1000));
    return {
      shiftStart: trainer.shiftStart,
      shiftEnd: trainer.shiftEnd,
      days,
      openDays: openDayKeys(slots),
    };
  }

  @Post("weekly-hours")
  async saveWeeklyHours(@CurrentUser() user: AuthUser, @Body() body: WeeklyHoursDto) {
    const trainer = await this.account(user.id);
    const saved = await this.booking.saveWeeklyHours(trainer.id, trainer.shiftStart, trainer.shiftEnd, body.days);
    const days = await weeklyHourRows(this.prisma).findMany({
      where: { trainerId: trainer.id },
      orderBy: { weekday: "asc" },
    });
    return { shiftStart: trainer.shiftStart, shiftEnd: trainer.shiftEnd, days, openDays: saved.openDays };
  }

  @Get("slots")
  async slots(@CurrentUser() user: AuthUser, @Query("from") from: string, @Query("to") to: string) {
    const trainer = await this.trainer(user.id);
    return this.booking.listSlots(trainer.id, new Date(from), new Date(to));
  }

  @Post("blocks/day")
  async blockDay(@CurrentUser() user: AuthUser, @Body() body: DayBlockDto) {
    const trainer = await this.trainer(user.id);
    return this.booking.blockDay(trainer.id, body.date);
  }

  @Delete("blocks/day")
  async unblockDay(@CurrentUser() user: AuthUser, @Query("date") date: string) {
    const trainer = await this.trainer(user.id);
    return this.booking.unblockDay(trainer.id, date);
  }

  @Get("members")
  async members(@CurrentUser() user: AuthUser) {
    const trainer = await this.trainer(user.id);
    const rows = await (this.prisma.profile.findMany.bind(this.prisma.profile) as unknown as (args: object) => Promise<{
      id: string;
      fullName: string | null;
      goal: string;
      phone: string | null;
      memberships: { status: string; startsAt: Date; endsAt: Date }[];
    }[]>)({
      where: { chosenTrainerId: trainer.id },
      include: { memberships: true },
      orderBy: { fullName: "asc" },
    });
    return rows.map((row) => {
      const standing = membershipStanding(row.memberships);
      return {
        id: row.id,
        fullName: row.fullName,
        goal: row.goal,
        phone: row.phone,
        membership: standing === "active" || standing === "pending" || standing === "expired" ? standing : "none",
      };
    });
  }

  @Get("members/:id")
  async memberDetail(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const trainer = await this.trainer(user.id);
    const member = await (this.prisma.profile.findUnique.bind(this.prisma.profile) as unknown as (args: object) => Promise<{
      id: string;
      fullName: string | null;
      email: string;
      phone: string | null;
      address: string | null;
      goal: string;
      chosenTrainerId: string | null;
      memberships: { status: string; startsAt: Date; endsAt: Date }[];
      foodLogs: {
        id: string;
        loggedOn: Date;
        meal: string;
        name: string;
        notes: string | null;
        grams: { toString(): string } | null;
        calories: number | null;
        proteinG: { toString(): string } | null;
        confidence: string | null;
        estimateSource: string | null;
      }[];
    } | null>)({
      where: { id },
      include: {
        memberships: true,
        foodLogs: { orderBy: [{ loggedOn: "desc" }, { createdAt: "desc" }] },
      },
    });
    if (!member || member.chosenTrainerId !== trainer.id) {
      throw new ForbiddenException("This member is not assigned to you");
    }
    const standing = membershipStanding(member.memberships);
    return {
      id: member.id,
      fullName: member.fullName,
      email: member.email,
      phone: member.phone,
      address: member.address,
      goal: member.goal,
      membership: standing === "active" || standing === "pending" || standing === "expired" ? standing : "none",
      foodLogs: member.foodLogs.map((row) => ({
        ...row,
        grams: row.grams == null ? null : Number(row.grams),
        proteinG: row.proteinG == null ? null : Number(row.proteinG),
        estimateSource: row.estimateSource ?? (row.calories != null ? "estimate" : null),
      })),
    };
  }

  @Get("blocks")
  async blocks(@CurrentUser() user: AuthUser) {
    const trainer = await this.trainer(user.id);
    return blockedSlots(this.prisma).findMany({
      where: { trainerId: trainer.id, startsAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
      orderBy: { startsAt: "asc" },
    });
  }

  @Post("blocks")
  async addBlock(@CurrentUser() user: AuthUser, @Body() body: BlockDto) {
    const trainer = await this.trainer(user.id);
    const startsAt = new Date(body.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw new BadRequestException("Choose a valid start time");
    return blockedSlots(this.prisma).upsert({
      where: { trainerId_startsAt: { trainerId: trainer.id, startsAt } },
      update: {},
      create: { trainerId: trainer.id, startsAt },
    });
  }

  @Delete("blocks/:id")
  async removeBlock(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const trainer = await this.trainer(user.id);
    return blockedSlots(this.prisma).deleteMany({ where: { id, trainerId: trainer.id } });
  }

  @Post("qr")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage() }))
  async uploadQr(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("Choose a QR image");
    const trainer = await this.trainer(user.id);
    const uploaded = await this.storage.uploadQr(file);
    const row = await (this.prisma.trainer.update.bind(this.prisma.trainer) as unknown as (args: object) => Promise<object>)({
      where: { id: trainer.id },
      data: { paymentQrPath: uploaded.path },
    });
    return { ...row, qrUrl: uploaded.publicUrl };
  }

  @Delete("availability/:id")
  async removeWindow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const trainer = await this.trainer(user.id);
    return this.prisma.trainerAvailability.deleteMany({
      where: { id, trainerId: trainer.id },
    });
  }

  @Get("appointments")
  @Roles("trainer")
  async appointments(@CurrentUser() user: AuthUser) {
    const trainer = await this.trainer(user.id);
    const rows = await this.prisma.appointment.findMany({
      where: { trainerId: trainer.id },
      include: { member: true, payment: { include: { refund: true } }, cancellationRequest: true },
      orderBy: { startsAt: "desc" },
    });
    return Promise.all(rows.map(async (row) => ({
      ...row,
      trainerSharePhp: trainerSharePhp(row),
      proofUrl: this.storage.getPublicUrl((row.payment as unknown as { proofStoragePath?: string | null } | null)?.proofStoragePath || null),
      memberAvatarUrl: this.storage.profilePublicUrl(row.member.avatarPath),
      ...(row.payment
        ? await duplicateMarks(this.prisma, {
            reference: row.payment.reference,
            proofSha256: row.payment.proofSha256,
            paymentId: row.payment.id,
          })
        : { duplicateReference: false, duplicateProof: false }),
    })));
  }

  @Post("appointments/:id/review")
  @Roles("trainer")
  review(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: ReviewDto) {
    return this.booking.reviewSessionPayment(user.id, id, body.approve, body.reason);
  }

  @Post("appointments/:id/approve")
  @Roles("trainer")
  approve(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.approveByTrainer(user.id, id, true);
  }

  @Post("appointments/:id/reject")
  @Roles("trainer")
  reject(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.approveByTrainer(user.id, id, false);
  }

  @Post("appointments/:id/complete")
  @Roles("trainer")
  complete(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.complete(user.id, id);
  }

  @Post("appointments/:id/no-show")
  @Roles("trainer")
  noShow(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.markNoShow(user.id, id);
  }

  @Post("appointments/:id/cancel")
  @Roles("trainer")
  cancel(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.cancelByTrainer(user.id, id);
  }
}

function openDayKeys(slots: { startsAt: string | Date }[]) {
  const keys: string[] = [];
  for (const slot of slots) {
    const shifted = new Date(new Date(slot.startsAt).getTime() + 8 * 60 * 60 * 1000);
    const key = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.slice(0, 6);
}
