import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Role } from "@prisma/client";
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Min } from "class-validator";
import { memoryStorage } from "multer";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { BookingService } from "./booking/booking.service";
import { PrismaService } from "./prisma";
import { StorageService } from "./storage";

class PlanDto {
  @IsString() name!: string;
  @IsInt() @Min(1) durationDays!: number;
  @IsNumber() @Min(0) pricePhp!: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class MembershipDto {
  @IsString() memberId!: string;
  @IsString() planId!: string;
}

class SettingsDto {
  @IsOptional() @IsNumber() @Min(0) sessionFeePhp?: number;
}

class AnnouncementDto {
  @IsString() title!: string;
  @IsString() body!: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
}

class RoleDto {
  @IsString() role!: Role;
}

@Controller("admin")
@Roles("admin")
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly storage: StorageService,
  ) {}

  @Get("dashboard")
  async dashboard() {
    const [members, trainers, verifying, queuedRefunds, upcoming] = await Promise.all([
      this.prisma.profile.count({ where: { role: "member" } }),
      this.prisma.trainer.count({ where: { isActive: true } }),
      this.prisma.payment.count({ where: { status: "verifying" } }),
      this.prisma.refund.count({ where: { status: "queued" } }),
      this.prisma.appointment.count({
        where: { status: { in: ["paid", "approved"] }, startsAt: { gte: new Date() } },
      }),
    ]);
    return { members, trainers, verifying, queuedRefunds, upcoming };
  }

  @Get("members")
  members() {
    return this.prisma.profile.findMany({
      where: { role: { in: ["member", "trainer", "admin"] } },
      orderBy: { createdAt: "desc" },
      include: { memberships: { include: { plan: true }, orderBy: { endsAt: "desc" }, take: 1 } },
    });
  }

  @Patch("users/:id/role")
  setRole(@Param("id") id: string, @Body() body: RoleDto) {
    return this.prisma.profile.update({ where: { id }, data: { role: body.role } });
  }

  @Get("trainers")
  trainers() {
    return this.prisma.trainer.findMany({
      include: { profile: true },
      orderBy: { createdAt: "desc" },
    });
  }

  @Patch("trainers/:id")
  patchTrainer(
    @Param("id") id: string,
    @Body() body: { bio?: string; isActive?: boolean },
  ) {
    return this.prisma.trainer.update({
      where: { id },
      data: { bio: body.bio, isActive: body.isActive },
      include: { profile: true },
    });
  }

  @Get("plans")
  plans() {
    return this.prisma.membershipPlan.findMany({ orderBy: { durationDays: "asc" } });
  }

  @Post("plans")
  createPlan(@Body() body: PlanDto) {
    return this.prisma.membershipPlan.create({
      data: {
        name: body.name,
        durationDays: body.durationDays,
        pricePhp: body.pricePhp,
        isActive: body.isActive ?? true,
      },
    });
  }

  @Post("memberships")
  async assignMembership(@Body() body: MembershipDto) {
    const plan = await this.prisma.membershipPlan.findUniqueOrThrow({
      where: { id: body.planId },
    });
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
    await this.prisma.membership.updateMany({
      where: { memberId: body.memberId, status: "active" },
      data: { status: "cancelled" },
    });
    return this.prisma.membership.create({
      data: {
        memberId: body.memberId,
        planId: plan.id,
        startsAt,
        endsAt,
        status: "active",
      },
      include: { plan: true, member: true },
    });
  }

  @Get("payments")
  payments(@Query("status") status?: string) {
    return this.prisma.payment.findMany({
      where: status ? { status: status as never } : undefined,
      include: {
        member: true,
        appointment: { include: { trainer: { include: { profile: true } } } },
        refund: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  @Post("payments/:id/verify")
  verify(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.verifyPayment(user.id, id, true);
  }

  @Post("payments/:id/reject")
  reject(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() body: { reason?: string },
  ) {
    return this.booking.verifyPayment(user.id, id, false, body.reason);
  }

  @Post("refunds/:id/sent")
  refundSent(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.markRefundSent(user.id, id);
  }

  @Get("settings")
  async settings() {
    const row = await this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } });
    return { ...row, qrUrl: this.storage.getPublicUrl(row.qrStoragePath) };
  }

  @Patch("settings")
  async patchSettings(@Body() body: SettingsDto) {
    return this.prisma.gymSettings.update({
      where: { id: "default" },
      data: { sessionFeePhp: body.sessionFeePhp },
    });
  }

  @Post("settings/qr")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage() }))
  async uploadQr(@UploadedFile() file: Express.Multer.File) {
    const uploaded = await this.storage.uploadQr(file);
    const row = await this.prisma.gymSettings.update({
      where: { id: "default" },
      data: { qrStoragePath: uploaded.path },
    });
    return { ...row, qrUrl: uploaded.publicUrl };
  }

  @Get("announcements")
  announcements() {
    return this.prisma.announcement.findMany({ orderBy: { createdAt: "desc" } });
  }

  @Post("announcements")
  createAnnouncement(@CurrentUser() user: AuthUser, @Body() body: AnnouncementDto) {
    return this.prisma.announcement.create({
      data: {
        title: body.title,
        body: body.body,
        isPublished: body.isPublished ?? true,
        createdById: user.id,
      },
    });
  }

  @Get("reports")
  async reports() {
    const payments = await this.prisma.payment.findMany({
      where: { status: "verified" },
    });
    const revenue = payments.reduce((sum, p) => sum + Number(p.amountPhp), 0);
    const refunds = await this.prisma.refund.findMany();
    const refundTotal = refunds.reduce((sum, r) => sum + Number(r.amountPhp), 0);
    const byStatus = await this.prisma.appointment.groupBy({
      by: ["status"],
      _count: true,
    });
    return {
      verifiedPayments: payments.length,
      revenuePhp: revenue,
      refundsQueuedPhp: refunds.filter((r) => r.status === "queued").reduce((s, r) => s + Number(r.amountPhp), 0),
      refundsSentPhp: refunds.filter((r) => r.status === "sent").reduce((s, r) => s + Number(r.amountPhp), 0),
      refundTotalPhp: refundTotal,
      appointments: byStatus,
    };
  }
}
