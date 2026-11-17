import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  BadRequestException,
  NotFoundException,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Prisma, Role } from "@prisma/client";
import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Max, Min } from "class-validator";
import { memoryStorage } from "multer";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { DenyCancellationDto } from "./booking/cancellation";
import { BookingService } from "./booking/booking.service";
import { PrismaService } from "./prisma";
import { StorageService } from "./storage";
import { clearSiteCache } from "./site.controller";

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
  @IsOptional() @IsInt() @Min(0) @Max(100) emergencyTrainerSharePercent?: number;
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
      this.prisma.membership.count({
        where: { status: "pending", proofStoragePath: { not: null } },
      }),
      this.prisma.refund.count({ where: { status: "queued" } }),
      this.prisma.membership.findMany({
        where: { status: "pending", proofStoragePath: { not: null } },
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
      include: {
        memberships: { include: { plan: true }, orderBy: { endsAt: "desc" }, take: 1 },
        refundRequests: {
          where: { status: "pending" },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { membership: { include: { plan: true } } },
        },
      },
    });
  }

  @Delete("members/:id")
  async removeMember(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    if (user.id === id) throw new BadRequestException("You cannot delete your own account");
    const profile = await this.prisma.profile.findUnique({
      where: { id },
      include: { trainer: { select: { id: true } } },
    });
    if (!profile) throw new NotFoundException("That account was not found");
    const announcements = await this.prisma.announcement.count({ where: { createdById: id } });
    if (announcements > 0) {
      throw new BadRequestException("This account cannot be deleted because they created an announcement.");
    }
    if (profile.trainer) {
      const sessions = await this.prisma.appointment.count({ where: { trainerId: profile.trainer.id } });
      if (sessions > 0) {
        throw new BadRequestException("This account cannot be deleted because this trainer still has appointments.");
      }
    }
    await this.storage.deleteAuthUser(id);
    try {
      await this.prisma.profile.delete({ where: { id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        return { ok: true };
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new BadRequestException("This account cannot be deleted because other records still use it.");
      }
      throw error;
    }
    return { ok: true };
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
  async patchTrainer(
    @Param("id") id: string,
    @Body() body: { bio?: string; isActive?: boolean; showOnWebsite?: boolean },
  ) {
    const row = await this.prisma.trainer.update({
      where: { id },
      data: { bio: body.bio, isActive: body.isActive, showOnWebsite: body.showOnWebsite },
      include: { profile: true },
    });
    clearSiteCache();
    return row;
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
  async refundMembership(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const request = await this.prisma.refundRequest.findFirst({
      where: { membershipId: id, status: "pending" },
      orderBy: { createdAt: "desc" },
    });
    if (!request) throw new BadRequestException("This member has not requested a refund");
    return this.approveRefundRequest(user, request.id);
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
    const row = await this.prisma.refundRequest.findUnique({
      where: { id },
      include: { membership: { include: { refund: true } } },
    });
    if (!row || row.status !== "pending") throw new BadRequestException("Only a pending refund request can be approved");
    if (!["active", "pending"].includes(row.membership.status)) {
      throw new BadRequestException("This membership cannot be refunded");
    }
    if (row.membership.refund) throw new BadRequestException("This membership already has a refund");
    const [, , request] = await this.prisma.$transaction([
      this.prisma.membership.update({
        where: { id: row.membershipId },
        data: { status: "cancelled" },
      }),
      this.prisma.refund.create({
        data: {
          membershipId: row.membershipId,
          amountPhp: row.amountPhp,
          reason: row.reason,
        },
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
        emergencyTrainerSharePercent: body.emergencyTrainerSharePercent,
      },
    });
  }

  @Get("cancellation-requests")
  cancellationRequests() {
    return this.prisma.cancellationRequest.findMany({
      include: {
        member: true,
        appointment: { include: { trainer: { include: { profile: true } }, payment: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  @Post("cancellation-requests/:id/approve")
  approveCancellation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.approveCancellation(user.id, id);
  }

  @Post("cancellation-requests/:id/deny")
  denyCancellation(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: DenyCancellationDto) {
    return this.booking.denyCancellation(user.id, id, body.denyNote);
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
    const [verified, mayaMemberships, staffMemberships, queued, sent, totalRefunds, byStatus] = await Promise.all([
      this.prisma.payment.aggregate({
        where: { status: "verified" },
        _count: { _all: true },
        _sum: { amountPhp: true },
      }),
      this.prisma.mayaCheckout.aggregate({
        where: { purpose: "membership", status: "paid", applied: true },
        _count: { _all: true },
        _sum: { amountPhp: true },
      }),
      this.prisma.membership.findMany({
        where: { reviewedById: { not: null }, status: { in: ["active", "expired", "cancelled"] } },
        select: { plan: { select: { pricePhp: true } } },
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
    const sessionPhp = Number(verified._sum.amountPhp || 0);
    const mayaPhp = Number(mayaMemberships._sum.amountPhp || 0);
    const staffPhp = staffMemberships.reduce((sum, row) => sum + Number(row.plan.pricePhp), 0);
    const refundsSentPhp = Number(sent._sum.amountPhp || 0);
    return {
      verifiedPayments: verified._count._all + mayaMemberships._count._all + staffMemberships.length,
      revenuePhp: sessionPhp + mayaPhp + staffPhp - refundsSentPhp,
      refundsQueuedPhp: Number(queued._sum.amountPhp || 0),
      refundsSentPhp,
      refundTotalPhp: Number(totalRefunds._sum.amountPhp || 0),
      appointments: byStatus,
    };
  }

}

function splitBenefits(value?: string) {
  if (!value?.trim()) return [];
  return value.split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean);
}
