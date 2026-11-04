import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  BadRequestException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Role } from "@prisma/client";
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Max, Min } from "class-validator";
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
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() benefits?: string;
}

class MembershipDto {
  @IsString() memberId!: string;
  @IsString() planId!: string;
}

class SettingsDto {
  @IsOptional() @IsNumber() @Min(0) sessionFeePhp?: number;
  @IsOptional() @IsInt() @Min(0) cancellationRefundHours?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) noShowRefundPercent?: number;
}

class RejectDto {
  @IsOptional() @IsString() reason?: string;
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
    const [members, trainers, verifying, queuedRefunds, pendingPreview, refundRequests] = await Promise.all([
      this.prisma.profile.count({ where: { role: "member" } }),
      this.prisma.trainer.count({ where: { isActive: true } }),
      this.prisma.membership.count({ where: { status: "pending" } }),
      this.prisma.refund.count({ where: { status: "queued" } }),
      this.prisma.membership.findMany({
        where: { status: "pending" },
        orderBy: { createdAt: "desc" },
        take: 6,
        include: { plan: true, member: true },
      }),
      this.prisma.refundRequest.findMany({
        include: { member: true, membership: { include: { plan: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    const rank: Record<string, number> = { pending: 0, approved: 1, denied: 2 };
    refundRequests.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.createdAt.getTime() - a.createdAt.getTime());
    return {
      members,
      trainers,
      verifying,
      queuedRefunds,
      pendingMemberships: verifying,
      pendingPreview,
      refundRequests,
    };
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
        description: body.description?.trim() || "",
        benefits: splitBenefits(body.benefits),
        durationDays: body.durationDays,
        pricePhp: body.pricePhp,
        isActive: body.isActive ?? true,
      },
    });
  }

  @Patch("plans/:id")
  patchPlan(@Param("id") id: string, @Body() body: PlanDto) {
    return this.prisma.membershipPlan.update({
      where: { id },
      data: {
        name: body.name,
        description: body.description?.trim() || "",
        benefits: splitBenefits(body.benefits),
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

  @Get("memberships")
  async memberships() {
    const rows = await this.prisma.membership.findMany({
      include: { plan: true, member: true, refund: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => ({
      ...row,
      proofUrl: this.storage.getPublicUrl(row.proofStoragePath),
    }));
  }

  @Post("memberships/:id/verify")
  async verifyMembership(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const row = await this.prisma.membership.findUnique({ where: { id }, include: { plan: true } });
    if (!row || row.status !== "pending") throw new BadRequestException("Only a pending membership payment can be verified");
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + row.plan.durationDays * 24 * 60 * 60 * 1000);
    await this.prisma.membership.updateMany({
      where: { memberId: row.memberId, status: "active" },
      data: { status: "cancelled" },
    });
    return this.prisma.membership.update({
      where: { id },
      data: { status: "active", startsAt, endsAt, reviewedAt: new Date(), reviewedById: user.id, rejectReason: null },
      include: { plan: true, member: true },
    });
  }

  @Post("memberships/:id/reject")
  async rejectMembership(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: RejectDto) {
    const row = await this.prisma.membership.findUnique({ where: { id } });
    if (!row || row.status !== "pending") throw new BadRequestException("Only a pending membership payment can be rejected");
    return this.prisma.membership.update({
      where: { id },
      data: {
        status: "rejected",
        rejectReason: body.reason?.trim() || "Rejected",
        reviewedAt: new Date(),
        reviewedById: user.id,
      },
      include: { plan: true, member: true },
    });
  }

  @Post("memberships/:id/cancel")
  async cancelMembership(@Param("id") id: string) {
    const row = await this.prisma.membership.findUnique({ where: { id } });
    if (!row || !["active", "pending"].includes(row.status)) {
      throw new BadRequestException("This membership cannot be cancelled");
    }
    return this.prisma.membership.update({
      where: { id },
      data: { status: "cancelled" },
      include: { plan: true, member: true },
    });
  }

  @Post("memberships/:id/refund")
  async refundMembership(@Param("id") id: string) {
    const row = await this.prisma.membership.findUnique({
      where: { id },
      include: { plan: true, refund: true },
    });
    if (!row || !["active", "pending"].includes(row.status)) {
      throw new BadRequestException("This membership cannot be refunded");
    }
    if (row.refund) {
      throw new BadRequestException("This membership already has a refund");
    }
    const [, refund] = await this.prisma.$transaction([
      this.prisma.membership.update({
        where: { id },
        data: { status: "cancelled" },
      }),
      this.prisma.refund.create({
        data: {
          membershipId: id,
          amountPhp: row.plan.pricePhp,
          reason: `Membership refund · ${row.plan.name}`,
        },
      }),
    ]);
    return refund;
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

  @Post("refund-requests/:id/approve")
  async approveRefundRequest(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const row = await this.prisma.refundRequest.findUnique({ where: { id } });
    if (!row || row.status !== "pending") throw new BadRequestException("Only a pending refund request can be approved");
    const [, request] = await this.prisma.$transaction([
      this.prisma.membership.update({
        where: { id: row.membershipId },
        data: { status: "cancelled" },
      }),
      this.prisma.refundRequest.update({
        where: { id },
        data: { status: "approved", reviewedAt: new Date(), reviewedById: user.id, denyNote: null },
        include: { member: true, membership: { include: { plan: true } } },
      }),
    ]);
    return request;
  }

  @Post("refund-requests/:id/deny")
  async denyRefundRequest(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: RejectDto) {
    const row = await this.prisma.refundRequest.findUnique({ where: { id } });
    if (!row || row.status !== "pending") throw new BadRequestException("Only a pending refund request can be denied");
    return this.prisma.refundRequest.update({
      where: { id },
      data: {
        status: "denied",
        denyNote: body.reason?.trim() || null,
        reviewedAt: new Date(),
        reviewedById: user.id,
      },
      include: { member: true, membership: { include: { plan: true } } },
    });
  }

  @Get("settings")
  async settings() {
    const row = await this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } });
    return {
      ...row,
      qrUrl: this.storage.getPublicUrl(row.qrStoragePath),
      sessionQrUrl: this.storage.getPublicUrl(row.qrStoragePath),
      membershipQrUrl: this.storage.getPublicUrl(row.membershipQrPath),
    };
  }

  @Patch("settings")
  async patchSettings(@Body() body: SettingsDto) {
    return this.prisma.gymSettings.update({
      where: { id: "default" },
      data: {
        sessionFeePhp: body.sessionFeePhp,
        cancellationRefundHours: body.cancellationRefundHours,
        noShowRefundPercent: body.noShowRefundPercent,
      },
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
    return { ...row, qrUrl: uploaded.publicUrl, sessionQrUrl: uploaded.publicUrl };
  }

  @Post("settings/membership-qr")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage() }))
  async uploadMembershipQr(@UploadedFile() file: Express.Multer.File) {
    const uploaded = await this.storage.uploadQr(file);
    const row = await this.prisma.gymSettings.update({
      where: { id: "default" },
      data: { membershipQrPath: uploaded.path },
    });
    return { ...row, membershipQrUrl: uploaded.publicUrl };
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
    const [verified, queued, sent, totalRefunds, byStatus] = await Promise.all([
      this.prisma.payment.aggregate({
        where: { status: "verified" },
        _count: { _all: true },
        _sum: { amountPhp: true },
      }),
      this.prisma.refund.aggregate({
        where: { status: "queued" },
        _sum: { amountPhp: true },
      }),
      this.prisma.refund.aggregate({
        where: { status: "sent" },
        _sum: { amountPhp: true },
      }),
      this.prisma.refund.aggregate({ _sum: { amountPhp: true } }),
      this.prisma.appointment.groupBy({
        by: ["status"],
        _count: true,
      }),
    ]);
    return {
      verifiedPayments: verified._count._all,
      revenuePhp: Number(verified._sum.amountPhp || 0),
      refundsQueuedPhp: Number(queued._sum.amountPhp || 0),
      refundsSentPhp: Number(sent._sum.amountPhp || 0),
      refundTotalPhp: Number(totalRefunds._sum.amountPhp || 0),
      appointments: byStatus,
    };
  }
}

function splitBenefits(value?: string) {
  if (!value?.trim()) return [];
  return value.split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean);
}
