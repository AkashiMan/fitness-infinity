import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Transform, Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, MinLength } from "class-validator";
import { memoryStorage } from "multer";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { BookingService, membershipStanding } from "./booking/booking.service";
import { PrismaService } from "./prisma";
import { mayaLabels } from "./maya/maya.lookup";
import { mayaSandboxEnabled } from "./maya/maya.rules";
import { StorageService } from "./storage";

class BookDto {
  @IsOptional() @IsString() trainerId?: string;
  @IsString() startsAt!: string;
  @IsOptional() @IsString() purpose?: string;
}

class TrainerChoiceDto {
  @IsString() trainerId!: string;
}

class FoodDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) loggedOn!: string;
  @IsIn(["breakfast", "lunch", "dinner", "snack"]) meal!: "breakfast" | "lunch" | "dinner" | "snack";
  @IsString() @MinLength(1) name!: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(10) @Max(5000) calories?: number;
}

const referencePattern = /^[A-Za-z0-9]{6,30}$/;
const referenceMessage = "Transaction reference number must be 6 to 30 letters or numbers.";

function trimReference({ value }: { value: unknown }) {
  return typeof value === "string" ? value.trim() : value;
}

class ReferenceDto {
  @Transform(trimReference)
  @IsString()
  @Matches(referencePattern, { message: referenceMessage })
  reference!: string;
}

class RescheduleDto {
  @IsString() startsAt!: string;
}

class PurchaseDto {
  @IsString() planId!: string;
  @Transform(trimReference)
  @IsString()
  @Matches(referencePattern, { message: referenceMessage })
  reference!: string;
}

export const REFUND_REASONS = [
  "I can no longer visit the gym",
  "I chose the wrong package",
  "Medical reason",
  "The schedule does not work for me",
  "Other",
] as const;

class RefundRequestDto {
  @IsIn(REFUND_REASONS) reason!: (typeof REFUND_REASONS)[number];
  @IsOptional() @IsString() detail?: string;
  @IsString() @MinLength(1) accountDetails!: string;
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
    const now = new Date();
    const [memberships, announcements, settings, profile, refundRequest] = await Promise.all([
      this.prisma.membership.findMany({
        where: { memberId: user.id },
        include: { plan: true },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.announcement.findMany({
        where: { isPublished: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } }),
      this.prisma.profile.findUnique({
        where: { id: user.id },
        include: { chosenTrainer: { include: { profile: true } } },
      }),
      this.prisma.refundRequest.findFirst({
        where: { memberId: user.id },
        orderBy: { createdAt: "desc" },
        include: { membership: { include: { plan: true } } },
      }),
    ]);
    const bookingGate = membershipStanding(memberships, now);
    const membership =
      memberships.find((row) => row.status === "active" && row.startsAt <= now && row.endsAt >= now) ||
      memberships.find((row) => row.status === "pending") ||
      memberships[0] ||
      null;
    const chosen = profile?.chosenTrainer;
    return {
      membership,
      announcements,
      sessionFeePhp: settings.sessionFeePhp,
      paymentAccountName: settings.paymentAccountName,
      sessionQrUrl: this.storage.getPublicUrl(settings.qrStoragePath),
      membershipQrUrl: this.storage.getPublicUrl(settings.membershipQrPath),
      qrUrl: this.storage.getPublicUrl(settings.qrStoragePath),
      canBook: bookingGate === "active",
      bookingGate,
      mayaEnabled: mayaSandboxEnabled(),
      refundRequest,
      refundReasons: REFUND_REASONS,
      chosenTrainer: chosen
        ? {
            id: chosen.id,
            name: chosen.profile.fullName || chosen.profile.email,
            specialization: chosen.specialization,
          }
        : null,
    };
  }

  @Post("refund-requests")
  @Roles("member")
  async requestRefund(@CurrentUser() user: AuthUser, @Body() body: RefundRequestDto) {
    const accountDetails = body.accountDetails.trim();
    if (!accountDetails) throw new BadRequestException("Refund account details are required");
    let reason: string = body.reason;
    if (body.reason === "Other") {
      const detail = body.detail?.trim() || "";
      if (!detail) throw new BadRequestException("Tell us a bit more about why you want a refund");
      reason = `Other: ${detail.slice(0, 300)}`;
    }
    const now = new Date();
    const memberships = await this.prisma.membership.findMany({
      where: { memberId: user.id },
      include: { plan: true },
      orderBy: { createdAt: "desc" },
    });
    const membership = refundableMembership(memberships, now);
    if (!membership) throw new BadRequestException("An active or pending package is required to request a refund");
    const pending = await this.prisma.refundRequest.findFirst({
      where: { membershipId: membership.id, status: "pending" },
    });
    if (pending) throw new BadRequestException("This package already has a refund request waiting for review");
    return this.prisma.refundRequest.create({
      data: {
        memberId: user.id,
        membershipId: membership.id,
        amountPhp: membership.plan.pricePhp,
        reason,
        accountDetails,
      },
      include: { membership: { include: { plan: true } } },
    });
  }

  @Get("memberships")
  async memberships(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.membership.findMany({
      where: { memberId: user.id },
      include: { plan: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => ({
      ...row,
      proofUrl: this.storage.getPublicUrl(row.proofStoragePath),
    }));
  }

  @Get("plans")
  plans() {
    return this.prisma.membershipPlan.findMany({
      where: { isActive: true },
      orderBy: { durationDays: "asc" },
    });
  }

  @Post("memberships")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage() }))
  async buyMembership(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: PurchaseDto,
  ) {
    if (!file) throw new BadRequestException("Payment proof is required");
    if (!body.reference?.trim()) throw new BadRequestException("Transaction reference number is required");
    const plan = await this.prisma.membershipPlan.findFirst({
      where: { id: body.planId, isActive: true },
    });
    if (!plan) throw new BadRequestException("That package is not available");
    const waiting = await this.prisma.membership.findFirst({
      where: { memberId: user.id, status: "pending" },
    });
    if (waiting && (waiting.proofStoragePath || waiting.planId !== body.planId)) {
      throw new BadRequestException("You already have a membership payment waiting for review");
    }
    const uploaded = await this.storage.uploadProof(file);
    if (waiting) {
      return this.prisma.membership.update({
        where: { id: waiting.id },
        data: { reference: body.reference.trim(), proofStoragePath: uploaded.path },
        include: { plan: true },
      });
    }
    const now = new Date();
    return this.prisma.membership.create({
      data: {
        memberId: user.id,
        planId: plan.id,
        startsAt: now,
        endsAt: now,
        status: "pending",
        reference: body.reference.trim(),
        proofStoragePath: uploaded.path,
      },
      include: { plan: true },
    });
  }

  @Get("trainers")
  trainers() {
    return this.prisma.trainer.findMany({
      where: { isActive: true },
      include: { profile: true },
      orderBy: { createdAt: "asc" },
    });
  }

  @Patch("trainer")
  async chooseTrainer(@CurrentUser() user: AuthUser, @Body() body: TrainerChoiceDto) {
    const trainer = await this.prisma.trainer.findFirst({
      where: { id: body.trainerId, isActive: true },
      include: { profile: true },
    });
    if (!trainer) throw new BadRequestException("Choose an active trainer");
    await this.prisma.profile.update({
      where: { id: user.id },
      data: { chosenTrainerId: trainer.id },
    });
    return {
      id: trainer.id,
      name: trainer.profile.fullName || trainer.profile.email,
      specialization: trainer.specialization,
    };
  }

  @Get("food")
  food(@CurrentUser() user: AuthUser) {
    return this.prisma.foodLog.findMany({
      where: { memberId: user.id },
      orderBy: [{ loggedOn: "desc" }, { createdAt: "desc" }],
    });
  }

  @Post("food")
  addFood(@CurrentUser() user: AuthUser, @Body() body: FoodDto) {
    return this.prisma.foodLog.create({
      data: {
        memberId: user.id,
        loggedOn: new Date(`${body.loggedOn}T00:00:00.000Z`),
        meal: body.meal,
        name: body.name.trim(),
        notes: body.notes?.trim() || null,
        calories: body.calories,
      },
    });
  }

  @Delete("food/:id")
  async removeFood(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const row = await this.prisma.foodLog.findFirst({ where: { id, memberId: user.id } });
    if (!row) throw new ForbiddenException("You can only delete your own food entry");
    await this.prisma.foodLog.delete({ where: { id } });
    return { ok: true };
  }

  @Get("slots")
  async slots(@CurrentUser() user: AuthUser, @Query("from") from: string, @Query("to") to: string) {
    if (!(await this.booking.hasActiveMembership(user.id))) {
      throw new ForbiddenException("An active membership is required to book a session");
    }
    const profile = await this.prisma.profile.findUnique({ where: { id: user.id } });
    const trainerId = (profile as { chosenTrainerId?: string | null } | null)?.chosenTrainerId;
    if (!trainerId) throw new ForbiddenException("Choose a trainer before booking a session");
    return this.booking.listSlots(trainerId, new Date(from), new Date(to));
  }

  @Get("appointments")
  async appointments(@CurrentUser() user: AuthUser) {
    const [rows, settings] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { memberId: user.id },
        include: { payment: { include: { refund: true } }, trainer: { include: { profile: true } } },
        orderBy: { startsAt: "desc" },
      }),
      this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } }),
    ]);
    const fallback = this.storage.getPublicUrl(settings.qrStoragePath);
    const labels = await mayaLabels(this.prisma, "payment", rows.flatMap((row) => row.payment ? [row.payment.id] : []));
    const mayaEnabled = mayaSandboxEnabled();
    return rows.map((row) => ({
      ...row,
      sessionQrUrl: this.storage.getPublicUrl(row.trainer.paymentQrPath) || fallback,
      paymentAccountName: settings.paymentAccountName,
      proofUrl: this.storage.getPublicUrl(row.payment?.proofStoragePath || null),
      maya: row.payment ? labels.get(row.payment.id) || null : null,
      mayaEnabled,
    }));
  }

  @Post("appointments")
  book(@CurrentUser() user: AuthUser, @Body() body: BookDto) {
    return this.booking.book(user.id, body.trainerId, new Date(body.startsAt), body.purpose);
  }

  @Post("appointments/:id/reference")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage() }))
  async reference(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: ReferenceDto,
  ) {
    if (!file) throw new BadRequestException("Payment proof is required");
    const uploaded = await this.storage.uploadProof(file);
    return this.booking.submitReference(user.id, id, body.reference, uploaded.path);
  }

  @Post("appointments/:id/reschedule")
  reschedule(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: RescheduleDto) {
    return this.booking.reschedule(user.id, id, new Date(body.startsAt));
  }

  @Post("appointments/:id/cancel")
  cancel(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.booking.cancelByMember(user.id, id);
  }
}

function refundableMembership<T extends { status: string; startsAt: Date; endsAt: Date }>(rows: T[], now: Date) {
  return rows.find((row) => row.status === "active" && row.startsAt <= now && row.endsAt >= now)
    || rows.find((row) => row.status === "pending")
    || null;
}
