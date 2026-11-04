import { BadRequestException, ForbiddenException, Injectable } from "@nestjs/common";
import {
  AppointmentStatus,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import { PrismaService } from "../prisma";

const HOLD_MS = 15 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_MINUTES = 60;
const BLOCKING_APPOINTMENT: AppointmentStatus[] = [
  "awaiting_payment",
  "verifying",
  "paid",
  "approved",
  "completed",
  "no_show",
];
const UNPAID_PAYMENT: PaymentStatus[] = ["awaiting_payment", "verifying"];

export function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60 * 1000);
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
        status: { in: ["awaiting_payment", "verifying"] },
        payment: { status: { in: UNPAID_PAYMENT } },
      },
    });
    if (open) {
      throw new BadRequestException("You already have an unpaid or unverified reservation");
    }
  }

  async slotIsFree(trainerId: string, startsAt: Date, endsAt: Date, ignoreId?: string) {
    await this.expireStaleHolds();
    const overlap = await this.prisma.appointment.findFirst({
      where: {
        trainerId,
        id: ignoreId ? { not: ignoreId } : undefined,
        status: { in: BLOCKING_APPOINTMENT },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
    });
    if (overlap) throw new BadRequestException("That time slot is no longer available");

    const window = await this.prisma.trainerAvailability.findFirst({
      where: {
        trainerId,
        startsAt: { lte: startsAt },
        endsAt: { gte: endsAt },
      },
    });
    if (!window) throw new BadRequestException("The trainer is not available at that time");
  }

  async listSlots(trainerId: string, from: Date, to: Date) {
    await this.expireStaleHolds();
    const [windows, booked] = await Promise.all([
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
    ]);

    const slots: { startsAt: string; endsAt: string }[] = [];
    for (const w of windows) {
      let cursor = new Date(Math.max(w.startsAt.getTime(), from.getTime()));
      const end = new Date(Math.min(w.endsAt.getTime(), to.getTime()));
      while (addMinutes(cursor, SESSION_MINUTES) <= end) {
        const slotEnd = addMinutes(cursor, SESSION_MINUTES);
        const taken = booked.some(
          (b) => b.startsAt < slotEnd && b.endsAt > cursor,
        );
        if (!taken) {
          slots.push({ startsAt: cursor.toISOString(), endsAt: slotEnd.toISOString() });
        }
        cursor = slotEnd;
      }
    }
    return slots;
  }

  async book(memberId: string, trainerId: string, startsAt: Date) {
    await this.assertCanBook(memberId);
    const endsAt = addMinutes(startsAt, SESSION_MINUTES);
    await this.slotIsFree(trainerId, startsAt, endsAt);
    const settings = await this.prisma.gymSettings.findUniqueOrThrow({
      where: { id: "default" },
    });
    const holdExpiresAt = new Date(Date.now() + HOLD_MS);

    return this.prisma.appointment.create({
      data: {
        memberId,
        trainerId,
        startsAt,
        endsAt,
        status: "awaiting_payment",
        holdExpiresAt,
        payment: {
          create: {
            memberId,
            amountPhp: settings.sessionFeePhp,
            status: "awaiting_payment",
          },
        },
      },
      include: {
        payment: true,
        trainer: { include: { profile: true } },
      },
    });
  }

  async submitReference(memberId: string, appointmentId: string, reference: string) {
    await this.expireStaleHolds();
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: true },
    });
    if (!appt || appt.memberId !== memberId) throw new ForbiddenException();
    if (appt.status !== "awaiting_payment") {
      throw new BadRequestException("This booking is not awaiting a payment reference");
    }
    if (!reference.trim()) throw new BadRequestException("Transaction reference is required");

    return this.prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        status: "verifying",
        payment: {
          update: {
            status: "verifying",
            reference: reference.trim(),
          },
        },
      },
      include: { payment: true, trainer: { include: { profile: true } } },
    });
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
          rejectReason: reason || "Rejected by admin",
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
            reason: "Admin rejected a verified payment",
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

  async complete(trainerProfileId: string, appointmentId: string) {
    const trainer = await this.prisma.trainer.findUnique({
      where: { profileId: trainerProfileId },
    });
    if (!trainer) throw new ForbiddenException();
    const appt = await this.prisma.appointment.findUnique({ where: { id: appointmentId } });
    if (!appt || appt.trainerId !== trainer.id) throw new ForbiddenException();
    if (appt.status !== "approved") throw new BadRequestException("Only approved sessions can be completed");
    return this.prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "completed", completedAt: new Date() },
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

    const amount = Number(appt.payment!.amountPhp) * 0.25;
    await this.prisma.$transaction([
      this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { status: "no_show" },
      }),
      this.prisma.refund.create({
        data: {
          paymentId: appt.payment!.id,
          amountPhp: amount,
          reason: "No-show (25% refund)",
        },
      }),
    ]);
    return this.prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } }, member: true },
    });
  }

  async cancelByMember(memberId: string, appointmentId: string, now = new Date()) {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } } },
    });
    if (!appt || appt.memberId !== memberId) throw new ForbiddenException();
    if (["cancelled", "expired", "completed", "no_show"].includes(appt.status)) {
      throw new BadRequestException("This appointment cannot be cancelled");
    }

    const refundable =
      appt.payment &&
      ["verified"].includes(appt.payment.status) &&
      appt.startsAt.getTime() - now.getTime() >= DAY_MS;

    await this.prisma.$transaction([
      this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { status: "cancelled", cancelledAt: now },
      }),
      ...(refundable && !appt.payment!.refund
        ? [
            this.prisma.refund.create({
              data: {
                paymentId: appt.payment!.id,
                amountPhp: appt.payment!.amountPhp,
                reason: "Cancelled at least 24 hours before the session",
              },
            }),
          ]
        : []),
    ]);
    return this.prisma.appointment.findUniqueOrThrow({
      where: { id: appointmentId },
      include: { payment: { include: { refund: true } }, trainer: { include: { profile: true } } },
    });
  }

  async markRefundSent(adminId: string, refundId: string) {
    return this.prisma.refund.update({
      where: { id: refundId },
      data: { status: "sent", sentAt: new Date(), sentById: adminId },
    });
  }
}
