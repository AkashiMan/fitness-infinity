import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpException, HttpStatus, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsIn, IsInt, IsOptional, IsString, Max, Min, MinLength } from "class-validator";
import { FoodEstimateDto, FoodLogDto } from "./food/food.dto";
import { estimateFood } from "./food/food.estimate";
import { estimateFromRemote, lookupPer100g } from "./food/food.lookup";
import { parseFoodQuery, portionGrams, rankFoods } from "./food/food.portion";
import { allowFoodEstimate, COULD_NOT_ESTIMATE, type TypedEstimate } from "./food/food.typed";
import { memoryStorage } from "multer";
import { CurrentUser, Roles } from "./auth/auth.decorators";
import { AuthUser } from "./auth/auth.types";
import { CancelSessionDto } from "./booking/cancellation";
import { BookingService, earliestBookableAt, membershipStanding } from "./booking/booking.service";
import { assertPlanPurchase } from "./format/plan-lock";
import { assertFreshPayment, normalizeReference, proofSha256, duplicateMarks } from "./payments/proof";
import { catalogFoods, memberFoodLogs, MemberFoodLog, PrismaService } from "./prisma";
import { StorageService } from "./storage";

class BookDto {
  @IsOptional() @IsString() trainerId?: string;
  @IsString() startsAt!: string;
  @IsOptional() @IsString() purpose?: string;
  @IsOptional() @IsInt() @Min(1) @Max(24) hours?: number;
}

class TrainerChoiceDto {
  @IsString() trainerId!: string;
}

class RescheduleDto {
  @IsString() startsAt!: string;
}

class PurchaseDto {
  @IsString() planId!: string;
  @IsString() reference!: string;
}

class ProofDto {
  @IsString() reference!: string;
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
    const markedRefund = refundRequest
      ? {
          ...refundRequest,
          ...(await duplicateMarks(this.prisma, {
            reference: refundRequest.membership.reference,
            proofSha256: refundRequest.membership.proofSha256,
            membershipId: refundRequest.membershipId,
          })),
        }
      : null;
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
      refundRequest: markedRefund,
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
    const reference = normalizeReference(body.reference);
    const hash = proofSha256(file.buffer);
    const plan = await this.prisma.membershipPlan.findFirst({
      where: { id: body.planId, isActive: true },
    });
    if (!plan) throw new BadRequestException("That package is not available");
    const existing = await this.prisma.membership.findMany({
      where: { memberId: user.id, status: { in: ["active", "pending"] } },
      select: { status: true, startsAt: true, endsAt: true },
    });
    assertPlanPurchase(existing);
    const uploaded = await this.storage.uploadProof(file);
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const again = await tx.membership.findMany({
        where: { memberId: user.id, status: { in: ["active", "pending"] } },
        select: { status: true, startsAt: true, endsAt: true },
      });
      assertPlanPurchase(again);
      await assertFreshPayment(tx, { reference, proofSha256: hash });
      return tx.membership.create({
        data: {
          memberId: user.id,
          planId: plan.id,
          startsAt: now,
          endsAt: now,
          status: "pending",
          reference,
          proofStoragePath: uploaded.path,
          proofSha256: hash,
        },
        include: { plan: true },
      });
    });
  }

  @Get("trainers")
  async trainers() {
    const rows = await this.prisma.trainer.findMany({
      where: { isActive: true, profile: { isActive: true } },
      include: { profile: true },
      orderBy: { createdAt: "asc" },
    });
    const from = earliestBookableAt();
    const to = new Date(from.getTime() + 28 * 24 * 60 * 60 * 1000);
    const open = await Promise.all(rows.map(async (row) => {
      const slots = await this.booking.listSlots(row.id, from, to);
      return { row, slots };
    }));
    return open
      .filter((item) => item.slots.length > 0)
      .map(({ row, slots }) => ({
        id: row.id,
        specialization: row.specialization,
        profile: { fullName: row.profile.fullName, email: row.profile.email },
        openSlots: slots.length,
        nextOpenAt: slots[0].startsAt,
      }));
  }

  @Patch("trainer")
  async chooseTrainer(@CurrentUser() user: AuthUser, @Body() body: TrainerChoiceDto) {
    const trainer = await this.prisma.trainer.findFirst({
      where: { id: body.trainerId, isActive: true, profile: { isActive: true } },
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

  @Get("foods")
  async foods(@Query("q") q?: string) {
    const needle = (q || "").trim();
    if (!needle) return [];
    const rows = await catalogFoods(this.prisma).findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });
    return rankFoods(needle, rows).map((row) => ({
      id: row.id,
      name: row.name,
      servingLabel: row.defaultServingLabel,
      servingGrams: Number(row.defaultServingGrams),
      kcalPer100g: row.kcalPer100g == null ? null : Number(row.kcalPer100g),
      proteinPer100g: row.proteinGPer100g == null ? null : Number(row.proteinGPer100g),
    }));
  }

  @Get("food")
  async food(@CurrentUser() user: AuthUser) {
    const rows = await memberFoodLogs(this.prisma).findMany({
      where: { memberId: user.id },
      orderBy: [{ loggedOn: "desc" }, { createdAt: "desc" }],
    });
    return rows.map(presentFoodLog);
  }

  @Post("food/estimate")
  async previewFood(@CurrentUser() user: AuthUser, @Body() body: FoodEstimateDto) {
    if (!allowFoodEstimate(user.id)) throw new HttpException("Too many estimates. Wait a moment.", HttpStatus.TOO_MANY_REQUESTS);
    return resolveTypedFood(body.text);
  }

  @Post("food")
  async addFood(@CurrentUser() user: AuthUser, @Body() body: FoodLogDto) {
    const loggedOn = new Date(`${body.loggedOn}T00:00:00.000Z`);
    if (body.text?.trim()) {
      const estimate = await resolveTypedFood(body.text);
      const row = await memberFoodLogs(this.prisma).create({
        data: {
          memberId: user.id,
          loggedOn,
          meal: body.meal,
          foodId: estimate.foodId,
          name: estimate.name,
          grams: estimate.grams,
          calories: estimate.calories,
          proteinG: estimate.proteinG,
          notes: body.notes ?? null,
        },
      });
      return presentFoodLog(row);
    }
    if (body.foodId) {
      const food = await catalogFoods(this.prisma).findFirst({ where: { id: body.foodId, isActive: true } });
      if (!food) throw new BadRequestException("Choose a food from the list");
      const grams = portionGrams({
        quantity: body.quantity!,
        unit: body.unit ?? null,
        servingLabel: food.defaultServingLabel,
        servingGrams: Number(food.defaultServingGrams),
      });
      if (grams == null || grams < 1 || grams > 2000) {
        throw new BadRequestException("Amount must be from 1 to 2000 grams.");
      }
      const estimate = estimateFood({
        kcalPer100g: food.kcalPer100g == null ? null : Number(food.kcalPer100g),
        proteinPer100g: food.proteinGPer100g == null ? null : Number(food.proteinGPer100g),
        grams,
      });
      if (estimate.calories != null && estimate.calories > 5000) {
        throw new BadRequestException("That portion is over 5000 kcal. Use a smaller amount.");
      }
      const row = await memberFoodLogs(this.prisma).create({
        data: {
          memberId: user.id,
          loggedOn,
          meal: body.meal,
          foodId: food.id,
          name: food.name,
          grams,
          calories: estimate.calories,
          proteinG: estimate.proteinG,
          notes: body.notes ?? null,
        },
      });
      return presentFoodLog(row);
    }
    const name = body.name?.trim();
    if (!name) throw new BadRequestException("Food name is required");
    const row = await memberFoodLogs(this.prisma).create({
      data: {
        memberId: user.id,
        loggedOn,
        meal: body.meal,
        name,
        calories: null,
        proteinG: null,
        notes: body.notes ?? null,
      },
    });
    return presentFoodLog(row);
  }

  @Delete("food/:id")
  async removeFood(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    const row = await this.prisma.foodLog.findFirst({ where: { id, memberId: user.id } });
    if (!row) throw new ForbiddenException("You can only delete your own food entry");
    await this.prisma.foodLog.delete({ where: { id } });
    return { ok: true };
  }

  @Get("openings")
  async openings(@CurrentUser() user: AuthUser, @Query("from") from: string, @Query("to") to: string) {
    if (!(await this.booking.hasActiveMembership(user.id))) {
      throw new ForbiddenException("An active membership is required to book a session");
    }
    const trainers = await this.prisma.trainer.findMany({
      where: { isActive: true, profile: { isActive: true } },
      include: { profile: true },
      orderBy: { createdAt: "asc" },
    });
    const earliest = earliestBookableAt();
    const start = new Date(from);
    const end = new Date(to);
    const grouped = new Map<string, { startsAt: string; endsAt: string; trainers: { id: string; name: string; specialization: string; qrUrl: string | null }[] }>();
    for (const trainer of trainers) {
      const slots = await this.booking.listSlots(trainer.id, start, end);
      const qrUrl = this.storage.getPublicUrl(trainer.paymentQrPath);
      for (const slot of slots) {
        if (new Date(slot.startsAt) < earliest) continue;
        const row = grouped.get(slot.startsAt) ?? { startsAt: slot.startsAt, endsAt: slot.endsAt, trainers: [] };
        row.trainers.push({
          id: trainer.id,
          name: trainer.profile.fullName || trainer.profile.email,
          specialization: trainer.specialization,
          qrUrl,
        });
        grouped.set(slot.startsAt, row);
      }
    }
    return [...grouped.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  @Get("slots")
  async slots(@CurrentUser() user: AuthUser, @Query("from") from: string, @Query("to") to: string) {
    if (!(await this.booking.hasActiveMembership(user.id))) {
      throw new ForbiddenException("An active membership is required to book a session");
    }
    const profile = await this.prisma.profile.findUnique({ where: { id: user.id } });
    const trainerId = (profile as { chosenTrainerId?: string | null } | null)?.chosenTrainerId;
    if (!trainerId) throw new ForbiddenException("Choose a trainer before booking a session");
    const slots = await this.booking.listSlots(trainerId, new Date(from), new Date(to));
    const earliest = earliestBookableAt();
    return slots.filter((slot) => new Date(slot.startsAt) >= earliest);
  }

  @Get("appointments")
  async appointments(@CurrentUser() user: AuthUser) {
    const [rows, settings] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { memberId: user.id },
        include: {
          payment: { include: { refund: true } },
          trainer: { include: { profile: true } },
          cancellationRequest: true,
        },
        orderBy: { startsAt: "desc" },
      }),
      this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } }),
    ]);
    return rows.map((row) => ({
      ...row,
      sessionQrUrl: this.storage.getPublicUrl(row.trainer.paymentQrPath),
      paymentAccountName: settings.paymentAccountName,
      proofUrl: this.storage.getPublicUrl(row.payment?.proofStoragePath || null),
      cancellationRefundHours: settings.cancellationRefundHours,
      emergencyTrainerSharePercent: settings.emergencyTrainerSharePercent,
    }));
  }

  @Post("appointments")
  book(@CurrentUser() user: AuthUser, @Body() body: BookDto) {
    return this.booking.book(user.id, body.trainerId, new Date(body.startsAt), body.purpose, body.hours);
  }

  @Post("appointments/:id/reference")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage() }))
  async reference(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: ProofDto,
  ) {
    if (!file) throw new BadRequestException("Payment proof is required");
    const reference = normalizeReference(body.reference);
    const uploaded = await this.storage.uploadProof(file);
    return this.booking.submitReference(user.id, id, uploaded.path, {
      reference,
      proofSha256: proofSha256(file.buffer),
    });
  }

  @Post("appointments/:id/reschedule")
  reschedule(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: RescheduleDto) {
    return this.booking.reschedule(user.id, id, new Date(body.startsAt));
  }

  @Post("appointments/:id/cancel")
  cancel(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: CancelSessionDto) {
    return this.booking.cancelByMember(user.id, id, body);
  }
}

async function resolveTypedFood(text: string): Promise<TypedEstimate> {
  const remote = await lookupPer100g(parseFoodQuery(text).name);
  const fromRemote = remote ? estimateFromRemote(text, remote) : null;
  if (fromRemote && "calories" in fromRemote) return fromRemote;
  if (fromRemote && "error" in fromRemote) throw new BadRequestException(fromRemote.error);
  throw new BadRequestException(COULD_NOT_ESTIMATE);
}

function presentFoodLog(row: MemberFoodLog) {
  return {
    ...row,
    grams: row.grams == null ? null : Number(row.grams),
    proteinG: row.proteinG == null ? null : Number(row.proteinG),
    estimateSource: row.estimateSource ?? (row.calories != null ? "estimate" : null),
  };
}

function refundableMembership<T extends { status: string; startsAt: Date; endsAt: Date }>(rows: T[], now: Date) {
  return rows.find((row) => row.status === "active" && row.startsAt <= now && row.endsAt >= now)
    || rows.find((row) => row.status === "pending")
    || null;
}
