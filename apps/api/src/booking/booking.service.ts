import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { splitEmergencyFee } from "./cancellation";
import {
  AppointmentStatus,
  Prisma,
} from "@prisma/client";
import { blockedSlots, PrismaService, weeklyHours as weeklyHourRows } from "../prisma";
import { assertFreshPayment } from "../payments/proof";

export const HOLD_MS = 15 * 60 * 1000;
const SESSION_MINUTES = 60;
const BOOKING_NOTICE_DAYS = 2;
const MANILA_MS = 8 * 60 * 60 * 1000;

function manilaWall(date: Date) {
  const shifted = new Date(date.getTime() + MANILA_MS);
  const jsDay = shifted.getUTCDay();
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: jsDay === 0 ? 7 : jsDay,
  };
}

function manilaInstant(y: number, m: number, d: number, hour: number, minute: number) {
  return new Date(Date.UTC(y, m, d, hour, minute) - MANILA_MS);
}

export function earliestBookableAt(now = new Date()) {
  const wall = manilaWall(now);
  return manilaInstant(wall.y, wall.m, wall.d + BOOKING_NOTICE_DAYS, 0, 0);
}

function parseHm(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return { hour, minute };
}

export function membershipStanding(
  rows: { status: string; startsAt: Date; endsAt: Date }[],
  at = new Date(),
) {
  if (rows.some((row) => row.status === "active" && row.startsAt <= at && row.endsAt >= at)) return "active";
  if (rows.some((row) => row.status === "pending")) return "pending";
  if (rows.some((row) => row.status === "expired")) return "expired";
  if (rows.some((row) => row.status === "cancelled")) return "cancelled";
  if (rows.some((row) => row.status === "rejected")) return "rejected";
  return "none";
}
const BLOCKING_APPOINTMENT: AppointmentStatus[] = [
  "awaiting_payment",
  "verifying",
  "paid",
  "approved",
  "completed",
  "no_show",
];
const OPEN_REQUEST: AppointmentStatus[] = ["awaiting_payment", "verifying", "paid"];
const OPEN_REQUEST_MESSAGE =
  "You already have a session waiting for your trainer. You can book another after they accept or reject it, or after the session is finished.";
export const SLOT_TAKEN_MESSAGE = "That time was just taken. Please pick another slot.";
const OVERLAP_CONSTRAINT = "appointments_no_overlapping_time";

function mentionsOverlap(error: unknown) {
  const parts: string[] = [];
  const seen = new Set<object>();
  const visit = (value: unknown, depth: number) => {
    if (value == null || depth > 8) return;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      parts.push(String(value));
      return;
    }
    if (typeof value !== "object") return;
    if (seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      value.forEach((item) => visit(item, depth + 1));
      return;
    }
    Object.values(value).forEach((item) => visit(item, depth + 1));
  };
  visit(error, 0);
  return parts.some((part) => part.includes("23P01") || part.includes(OVERLAP_CONSTRAINT));
}

export function slotTaken(error: unknown) {
  if (mentionsOverlap(error)) return true;
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") return false;
  const target = error.meta?.target;
  const text = Array.isArray(target) ? target.join(",") : String(target || "");
  return text.includes("appointments_one_slot_per_trainer") || (text.includes("trainer_id") && text.includes("starts_at"));
}

function rethrowBookingConflict(error: unknown): never {
  if (slotTaken(error)) throw new ConflictException(SLOT_TAKEN_MESSAGE);
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new BadRequestException(OPEN_REQUEST_MESSAGE);
  }
  throw error;
}

async function lockTrainer(tx: { $queryRaw: PrismaService["$queryRaw"] }, trainerId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM trainers WHERE id = ${trainerId} FOR UPDATE`;
  if (!rows.length) throw new ForbiddenException("Choose an active trainer before booking a session");
}

export function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

export function wholeHours(hours?: number) {
  const value = hours ?? 1;
  if (!Number.isInteger(value) || value < 1 || value > 24) {
    throw new BadRequestException("Choose between 1 and 24 hours inside the trainer's hours");
  }
  return value;
}

export function isBlockingStatus(status: AppointmentStatus) {
  return BLOCKING_APPOINTMENT.includes(status);
}

@Injectable()
export class BookingService {
  constructor(private readonly prisma: PrismaService) {}

  async expireStaleHolds(now = new Date()) {
    const stale = await this.prisma.appointment.findMany({
      where: {
        status: "awaiting_payment",
        holdExpiresAt: { lt: now },
      },
      include: { payment: true },
    });

    for (const appt of stale) {
      await this.prisma.$transaction([
        this.prisma.appointment.update({
          where: { id: appt.id },
          data: { status: "expired" },
        }),
        ...(appt.payment
          ? [
              this.prisma.payment.update({
                where: { id: appt.payment.id },
                data: { status: "expired" },
              }),
            ]
          : []),
      ]);
    }
    return stale.length;
  }

  async hasActiveMembership(memberId: string, at = new Date()) {
    const membership = await this.prisma.membership.findFirst({
      where: {
        memberId,
        status: "active",
        startsAt: { lte: at },
        endsAt: { gte: at },
      },
    });
    return Boolean(membership);
  }

  async assertCanBook(memberId: string) {
    await this.expireStaleHolds();
    if (!(await this.hasActiveMembership(memberId))) {
      throw new ForbiddenException("An active membership is required to book a session");
    }
    const open = await this.prisma.appointment.findFirst({
      where: {
        memberId,
        status: { in: OPEN_REQUEST },
      },
    });
    if (open) throw new BadRequestException(OPEN_REQUEST_MESSAGE);
  }

  async slotIsFree(trainerId: string, startsAt: Date, endsAt: Date, ignoreId?: string) {
    await this.expireStaleHolds();
    await this.assertSlotOpen(this.prisma, trainerId, startsAt, endsAt, ignoreId);
  }

  private async assertSlotOpen(
    db: Pick<PrismaService, "appointment" | "trainerAvailability">,
    trainerId: string,
    startsAt: Date,
    endsAt: Date,
    ignoreId?: string,
  ) {
    const overlap = await db.appointment.findFirst({
      where: {
        trainerId,
        id: ignoreId ? { not: ignoreId } : undefined,
        status: { in: BLOCKING_APPOINTMENT },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
    });
    if (overlap) throw new BadRequestException("That time slot is no longer available");

    const blocked = await blockedSlots(db).findMany({
      where: { trainerId, startsAt: { gte: startsAt, lt: endsAt } },
    });
    if (blocked.length) throw new BadRequestException("That time slot is blocked");

    const window = await db.trainerAvailability.findFirst({
      where: {
        trainerId,
        startsAt: { lte: startsAt },
        endsAt: { gte: endsAt },
      },
    });
    if (!window) throw new BadRequestException("The trainer is not available at that time");
  }

  async listSlots(trainerId: string, from: Date, to: Date) {
    const [windows, booked, blocked] = await Promise.all([
      this.prisma.trainerAvailability.findMany({
        where: { trainerId, startsAt: { lt: to }, endsAt: { gt: from } },
        orderBy: { startsAt: "asc" },
      }),
      this.prisma.appointment.findMany({
        where: {
          trainerId,
          status: { in: BLOCKING_APPOINTMENT },
          startsAt: { lt: to },
          endsAt: { gt: from },
        },
      }),
      blockedSlots(this.prisma).findMany({
        where: { trainerId, startsAt: { gte: from, lt: to } },
      }),
    ]);
    const blockedAt = new Set(blocked.map((slot) => slot.startsAt.getTime()));

    const slots: { startsAt: string; endsAt: string }[] = [];
    for (const w of windows) {
      let cursor = new Date(Math.max(w.startsAt.getTime(), from.getTime()));
      const end = new Date(Math.min(w.endsAt.getTime(), to.getTime()));
      while (addMinutes(cursor, SESSION_MINUTES) <= end) {
        if (cursor.getTime() < Date.now()) {
          cursor = addMinutes(cursor, SESSION_MINUTES);
          continue;
        }
        const slotEnd = addMinutes(cursor, SESSION_MINUTES);
        const taken = booked.some(
          (b) => b.startsAt < slotEnd && b.endsAt > cursor,
        );
        if (!taken && !blockedAt.has(cursor.getTime())) {
          slots.push({ startsAt: cursor.toISOString(), endsAt: slotEnd.toISOString() });
        }
        cursor = slotEnd;
      }
    }
    return slots;
  }

  manilaDayRange(date: string) {
    const [y, m, d] = date.split("-").map(Number);
    if (!y || !m || !d) throw new BadRequestException("Choose a valid day");
    return { from: manilaInstant(y, m - 1, d, 0, 0), to: manilaInstant(y, m - 1, d + 1, 0, 0) };
  }

  async saveWeeklyHours(
    trainerId: string,
    shiftStart: string,
    shiftEnd: string,
    days: { weekday: number; enabled: boolean; startTime: string; endTime: string }[],
  ) {
    for (const day of days) {
      if (day.weekday < 1 || day.weekday > 7) throw new BadRequestException("Choose a weekday");
      if (!day.enabled) continue;
      if (day.startTime >= day.endTime) throw new BadRequestException("End time must be after the start time");
      if (day.startTime < shiftStart || day.endTime > shiftEnd) {
        throw new BadRequestException(`Hours must stay inside your booking hours ${shiftStart}–${shiftEnd}`);
      }
    }
    const now = new Date();
    await weeklyHourRows(this.prisma).deleteMany({ where: { trainerId } });
    if (days.length) {
      await weeklyHourRows(this.prisma).createMany({
        data: days.map((day) => ({
          trainerId,
          weekday: day.weekday,
          enabled: day.enabled,
          startTime: day.startTime,
          endTime: day.endTime,
        })),
      });
    }
    await this.prisma.trainerAvailability.deleteMany({
      where: { trainerId, endsAt: { gt: now } },
    });
    const windows: { trainerId: string; startsAt: Date; endsAt: Date }[] = [];
    const today = manilaWall(now);
    for (let offset = 0; offset < 28; offset += 1) {
      const wall = manilaWall(manilaInstant(today.y, today.m, today.d + offset, 12, 0));
      const rule = days.find((day) => day.weekday === wall.weekday && day.enabled);
      if (!rule) continue;
      const startHm = parseHm(rule.startTime);
      const endHm = parseHm(rule.endTime);
      let startsAt = manilaInstant(wall.y, wall.m, wall.d, startHm.hour, startHm.minute);
      const endsAt = manilaInstant(wall.y, wall.m, wall.d, endHm.hour, endHm.minute);
      if (startsAt < now) {
        const current = manilaWall(now);
        const nextHour = current.minute === 0 ? current.hour : current.hour + 1;
        startsAt = manilaInstant(wall.y, wall.m, wall.d, nextHour, 0);
      }
      if (startsAt >= endsAt) continue;
      windows.push({ trainerId, startsAt, endsAt });
    }
    if (windows.length) await this.prisma.trainerAvailability.createMany({ data: windows });
    const slots = await this.listSlots(trainerId, now, new Date(now.getTime() + 28 * 24 * 60 * 60 * 1000));
    const openDays: string[] = [];
    for (const slot of slots) {
      const wall = manilaWall(new Date(slot.startsAt));
      const key = `${wall.y}-${String(wall.m + 1).padStart(2, "0")}-${String(wall.d).padStart(2, "0")}`;
      if (!openDays.includes(key)) openDays.push(key);
    }
    return { openDays: openDays.slice(0, 6) };
  }

  async blockDay(trainerId: string, date: string) {
    const range = this.manilaDayRange(date);
    const slots = await this.listSlots(trainerId, range.from, range.to);
    for (const slot of slots) {
      await blockedSlots(this.prisma).upsert({
        where: { trainerId_startsAt: { trainerId, startsAt: new Date(slot.startsAt) } },
        update: {},
        create: { trainerId, startsAt: new Date(slot.startsAt) },
      });
    }
    return { count: slots.length };
  }

  async unblockDay(trainerId: string, date: string) {
    const range = this.manilaDayRange(date);
    return blockedSlots(this.prisma).deleteMany({
      where: { trainerId, startsAt: { gte: range.from, lt: range.to } },
    });
  }

  async book(memberId: string, _requestedTrainerId: string | undefined, startsAt: Date, purpose?: string, hours?: number) {
    const length = wholeHours(hours);
    await this.assertCanBook(memberId);
    const member = await this.prisma.profile.findUniqueOrThrow({ where: { id: memberId } });
    const trainerId = (member as { chosenTrainerId?: string | null }).chosenTrainerId;
    if (!trainerId) throw new ForbiddenException("Choose a trainer before booking a session");
    const trainer = await this.prisma.trainer.findUnique({
      where: { id: trainerId },
      include: { profile: { select: { isActive: true } } },
    });
    if (!trainer?.isActive || trainer.profile?.isActive === false) {
      throw new ForbiddenException("Choose an active trainer before booking a session");
    }
    if (startsAt < earliestBookableAt()) {
      throw new BadRequestException("Book at least 2 days ahead so your trainer can prepare");
    }
    const endsAt = addMinutes(startsAt, length * 60);
    await this.slotIsFree(trainerId, startsAt, endsAt);
    const settings = await this.prisma.gymSettings.findUniqueOrThrow({
      where: { id: "default" },
    });
    const holdExpiresAt = new Date(Date.now() + HOLD_MS);

    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockTrainer(tx, trainerId);
        await this.assertSlotOpen(tx, trainerId, startsAt, endsAt);
        return tx.appointment.create({
          data: {
            memberId,
            trainerId,
            startsAt,
            endsAt,
            purpose: purpose?.trim() || "Training session",
            memberGoal: (member as { goal?: string }).goal || "Maintenance",
            status: "awaiting_payment",
            holdExpiresAt,
            payment: {
              create: {
                memberId,
                amountPhp: new Prisma.Decimal(settings.sessionFeePhp).mul(length),
                status: "awaiting_payment",
              },
            },
          },
          include: {
            payment: true,
            trainer: { include: { profile: true } },
          },
        });
      });
    } catch (error) {
      rethrowBookingConflict(error);
    }
  }

  async submitReference(
    memberId: string,
    appointmentId: string,
    proofPath?: string | null,
    proof?: { reference: string; proofSha256: string },
  ) {
    await this.expireStaleHolds();
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: true },
    });
    if (!appt || appt.memberId !== memberId) throw new ForbiddenException();
    if (appt.status !== "awaiting_payment") {
      throw new BadRequestException("This booking is not awaiting payment proof");
    }
    if (!proofPath) throw new BadRequestException("Payment proof is required");

    if (!proof) throw new BadRequestException("Transaction reference number is required");
    return this.prisma.$transaction(async (tx) => {
      await assertFreshPayment(tx, {
        reference: proof.reference,
        proofSha256: proof.proofSha256,
        paymentId: appt.payment?.id,
      });
      return tx.appointment.update({
        where: { id: appointmentId },
        data: {
          status: "verifying",
          payment: {
            update: {
              status: "verifying",
              reference: proof.reference,
              proofStoragePath: proofPath,
              proofSha256: proof.proofSha256,
            },
          },
        },
        include: { payment: true, trainer: { include: { profile: true } } },
      });
    });
  }

  async reschedule(memberId: string, appointmentId: string, startsAt: Date) {
    await this.expireStaleHolds();
    const appt = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!appt || appt.memberId !== memberId) throw new ForbiddenException();
    if (OPEN_REQUEST.includes(appt.status)) {
      throw new BadRequestException("This session is waiting for trainer approval");
    }
    if (["completed", "cancelled", "expired", "no_show"].includes(appt.status) || appt.endsAt <= new Date()) {
      throw new BadRequestException("This session cannot be moved");
    }
    if (startsAt <= new Date()) throw new BadRequestException("Choose a future slot");
    if (startsAt < earliestBookableAt()) {
      throw new BadRequestException("Book at least 2 days ahead so your trainer can prepare");
    }
    const minutes = Math.round((appt.endsAt.getTime() - appt.startsAt.getTime()) / 60000);
    if (!Number.isFinite(minutes) || minutes < 60) throw new BadRequestException("This session cannot be moved");
    const endsAt = addMinutes(startsAt, minutes);
    await this.slotIsFree(appt.trainerId, startsAt, endsAt, appt.id);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockTrainer(tx, appt.trainerId);
        await this.assertSlotOpen(tx, appt.trainerId, startsAt, endsAt, appt.id);
        return tx.appointment.update({
          where: { id: appointmentId },
          data: { startsAt, endsAt },
          include: { payment: true, trainer: { include: { profile: true } } },
        });
      });
    } catch (error) {
      rethrowBookingConflict(error);
    }
  }

  async verifyPayment(adminId: string, paymentId: string, approve: boolean, reason?: string) {
    await this.expireStaleHolds();
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { appointment: true, refund: true },
    });
    if (!payment) throw new BadRequestException("Payment not found");

    if (approve) {
      if (payment.status !== "verifying") {
        throw new BadRequestException("Only verifying payments can be verified");
      }
      return this.prisma.payment.update({
        where: { id: paymentId },
        data: {
          status: "verified",
          verifiedAt: new Date(),
          verifiedById: adminId,
          appointment: { update: { status: "paid", holdExpiresAt: null } },
        },
        include: { appointment: true, refund: true },
      });
    }

    if (!["verifying", "verified"].includes(payment.status)) {
      throw new BadRequestException("This payment cannot be rejected");
    }
    const wasVerified = payment.status === "verified";
    const ops: Prisma.PrismaPromise<unknown>[] = [
      this.prisma.payment.update({
        where: { id: paymentId },
        data: {
          status: "rejected",
          rejectedAt: new Date(),
          rejectReason: reason || "Rejected",
        },
      }),
      this.prisma.appointment.update({
        where: { id: payment.appointmentId },
        data: { status: "cancelled", cancelledAt: new Date() },
      }),
    ];
    if (wasVerified && !payment.refund) {
      ops.push(
        this.prisma.refund.create({
          data: {
            paymentId,
            amountPhp: payment.amountPhp,
            reason: "Rejected after the session payment was verified",
          },
        }),
      );
    }
    await this.prisma.$transaction(ops);
    return this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { appointment: true, refund: true },
    });
  }

  async approveByTrainer(trainerProfileId: string, appointmentId: string, approve: boolean) {
    const trainer = await this.prisma.trainer.findUnique({
      where: { profileId: trainerProfileId },
    });
    if (!trainer) throw new ForbiddenException();
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } } },
    });
    if (!appt || appt.trainerId !== trainer.id) throw new ForbiddenException();
    if (appt.status !== "paid" || appt.payment?.status !== "verified") {
      throw new BadRequestException("Only a verified paid session can be approved or rejected by a trainer");
    }
    if (approve) {
      return this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { status: "approved" },
        include: { payment: true, member: true },
      });
    }
    await this.prisma.$transaction([
      this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { status: "cancelled", cancelledAt: new Date() },
      }),
      this.prisma.refund.create({
        data: {
          paymentId: appt.payment!.id,
          amountPhp: appt.payment!.amountPhp,
          reason: "Trainer rejected a verified paid session",
        },
      }),
    ]);
    return this.prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } }, member: true },
    });
  }

  async complete(trainerProfileId: string, appointmentId: string, now = new Date()) {
    const trainer = await this.prisma.trainer.findUnique({
      where: { profileId: trainerProfileId },
    });
    if (!trainer) throw new ForbiddenException();
    const appt = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!appt || appt.trainerId !== trainer.id) throw new ForbiddenException();
    if (appt.status !== "approved") throw new BadRequestException("Only approved sessions can be completed");
    if (appt.endsAt > now) throw new BadRequestException("A session can be completed only after it has ended");
    return this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "completed", completedAt: now },
      include: { payment: true, member: true },
    });
  }

  async reviewSessionPayment(trainerProfileId: string, appointmentId: string, approve: boolean, reason?: string) {
    const trainer = await this.prisma.trainer.findUnique({
      where: { profileId: trainerProfileId },
    });
    if (!trainer) throw new ForbiddenException();
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: true },
    });
    if (!appt || appt.trainerId !== trainer.id || !appt.payment) throw new ForbiddenException();
    if (appt.status !== "verifying" || appt.payment.status !== "verifying") {
      throw new BadRequestException("Only a submitted session payment can be reviewed");
    }
    const note = reason?.trim() || "";
    if (!approve && (note.length < 5 || note.length > 300)) {
      throw new BadRequestException("Write a reason of 5 to 300 characters");
    }
    if (approve) {
      return this.prisma.appointment.update({
        where: { id: appointmentId },
        data: {
          status: "approved",
          holdExpiresAt: null,
          payment: {
            update: {
              status: "verified",
              verifiedAt: new Date(),
              verifiedById: trainerProfileId,
            },
          },
        },
        include: { payment: true, member: true },
      });
    }
    await this.prisma.$transaction([
      this.prisma.payment.update({
        where: { id: appt.payment.id },
        data: {
          status: "rejected",
          rejectedAt: new Date(),
          rejectReason: note,
        },
      }),
      this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "trainer", cancelReason: note },
      }),
    ]);
    return this.prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: { payment: true, member: true },
    });
  }

  async markNoShow(trainerProfileId: string, appointmentId: string, now = new Date()) {
    const trainer = await this.prisma.trainer.findUnique({
      where: { profileId: trainerProfileId },
    });
    if (!trainer) throw new ForbiddenException();
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } } },
    });
    if (!appt || appt.trainerId !== trainer.id) throw new ForbiddenException();
    if (appt.status !== "approved") throw new BadRequestException("Only an approved session can be marked no-show");
    if (appt.endsAt > now) throw new BadRequestException("A session can be marked no-show only after it has elapsed");

    const rules = await this.refundRules();
    const amount = (Number(appt.payment!.amountPhp) * rules.percent) / 100;
    await this.prisma.$transaction([
      this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { status: "no_show" },
      }),
      this.prisma.refund.create({
        data: {
          paymentId: appt.payment!.id,
          amountPhp: amount,
          reason: `No-show (${rules.percent}% refund)`,
        },
      }),
    ]);
    return this.prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } }, member: true },
    });
  }

  async cancelByMember(
    memberId: string,
    appointmentId: string,
    input: { reason: string; emergency?: boolean },
    now = new Date(),
  ) {
    const reason = input.reason?.trim() || "";
    if (reason.length < 5 || reason.length > 300) {
      throw new BadRequestException("A reason of 5 to 300 characters is required");
    }
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } } },
    });
    if (!appt || appt.memberId !== memberId) throw new ForbiddenException();
    if (OPEN_REQUEST.includes(appt.status)) {
      throw new BadRequestException("This session is waiting for trainer approval");
    }
    return this.applyCancel(appt, { by: "member", reason, emergency: Boolean(input.emergency) }, now);
  }

  async cancelByTrainer(trainerProfileId: string, appointmentId: string, now = new Date()) {
    const trainer = await this.prisma.trainer.findUnique({
      where: { profileId: trainerProfileId },
    });
    if (!trainer) throw new ForbiddenException();
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } } },
    });
    if (!appt || appt.trainerId !== trainer.id) throw new ForbiddenException();
    return this.applyCancel(appt, { by: "trainer", reason: null, emergency: false }, now);
  }

  async approveCancellation(adminId: string, requestId: string) {
    const row = await this.prisma.cancellationRequest.findUnique({
      where: { id: requestId },
      include: { appointment: { include: { payment: { include: { refund: true } } } } },
    });
    if (!row) throw new NotFoundException("Cancellation request not found");
    if (row.status === "approved") return row;
    if (row.status !== "pending") throw new BadRequestException("Only a pending cancellation request can be approved");
    const payment = row.appointment.payment;
    if (!payment) throw new BadRequestException("This session has no payment");
    const split = splitEmergencyFee(Number(payment.amountPhp), row.trainerSharePercent);
    await this.prisma.$transaction([
      this.prisma.cancellationRequest.update({
        where: { id: row.id },
        data: {
          status: "approved",
          refundAmountPhp: split.refundAmountPhp,
          trainerSharePhp: split.trainerSharePhp,
          reviewedAt: new Date(),
          reviewedById: adminId,
          denyNote: null,
        },
      }),
      ...(payment.refund
        ? []
        : [
            this.prisma.refund.create({
              data: {
                paymentId: payment.id,
                amountPhp: split.refundAmountPhp,
                reason: "Emergency cancellation",
              },
            }),
          ]),
    ]);
    return this.prisma.cancellationRequest.findUniqueOrThrow({ where: { id: row.id } });
  }

  async denyCancellation(adminId: string, requestId: string, denyNote?: string | null) {
    const row = await this.prisma.cancellationRequest.findUnique({ where: { id: requestId } });
    if (!row) throw new NotFoundException("Cancellation request not found");
    if (row.status === "denied") return row;
    if (row.status !== "pending") throw new BadRequestException("Only a pending cancellation request can be denied");
    return this.prisma.cancellationRequest.update({
      where: { id: row.id },
      data: {
        status: "denied",
        denyNote: denyNote?.trim() || null,
        reviewedAt: new Date(),
        reviewedById: adminId,
      },
    });
  }

  private async applyCancel(
    appt: {
      id: string;
      memberId: string;
      status: string;
      startsAt: Date;
      payment: { id: string; status: string; amountPhp: Prisma.Decimal | number | string; refund: { id: string } | null } | null;
    },
    input: { by: "member" | "trainer"; reason: string | null; emergency: boolean },
    now: Date,
  ) {
    if (["cancelled", "expired", "completed", "no_show"].includes(appt.status)) {
      throw new BadRequestException("This appointment cannot be cancelled");
    }
    const rules = await this.refundRules();
    const verified = appt.payment?.status === "verified";
    const inside = appt.startsAt.getTime() - now.getTime() < rules.hours * 60 * 60 * 1000;
    const fullRefund = Boolean(verified && !inside && appt.payment && !appt.payment.refund);
    const emergency = input.by === "member" && input.emergency && Boolean(verified && inside);
    const split = emergency && appt.payment
      ? splitEmergencyFee(Number(appt.payment.amountPhp), rules.emergencyShare)
      : null;

    await this.prisma.$transaction([
      this.prisma.appointment.update({
        where: { id: appt.id },
        data: {
          status: "cancelled",
          cancelledAt: now,
          cancelReason: input.reason,
          cancelledBy: input.by,
        },
      }),
      ...(fullRefund
        ? [
            this.prisma.refund.create({
              data: {
                paymentId: appt.payment!.id,
                amountPhp: appt.payment!.amountPhp,
                reason: `Cancelled at least ${rules.hours} hours before the session`,
              },
            }),
          ]
        : []),
      ...(split && appt.payment
        ? [
            this.prisma.cancellationRequest.create({
              data: {
                appointmentId: appt.id,
                memberId: appt.memberId,
                reason: input.reason || "",
                trainerSharePercent: rules.emergencyShare,
                refundAmountPhp: split.refundAmountPhp,
                trainerSharePhp: split.trainerSharePhp,
              },
            }),
          ]
        : []),
    ]);
    return this.prisma.appointment.findUniqueOrThrow({
      where: { id: appt.id },
      include: { payment: { include: { refund: true } }, trainer: { include: { profile: true } }, cancellationRequest: true },
    });
  }

  private async refundRules() {
    const settings = await this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } }) as {
      cancellationRefundHours?: number;
      noShowRefundPercent?: number;
      emergencyTrainerSharePercent?: number;
    };
    return {
      hours: settings.cancellationRefundHours ?? 24,
      percent: settings.noShowRefundPercent ?? 25,
      emergencyShare: settings.emergencyTrainerSharePercent ?? 0,
    };
  }

  async markRefundSent(adminId: string, refundId: string) {
    return this.prisma.refund.update({
      where: { id: refundId },
      data: { status: "sent", sentAt: new Date(), sentById: adminId },
    });
  }
}
