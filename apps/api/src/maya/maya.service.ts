import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "crypto";
import { Prisma } from "@prisma/client";
import { HOLD_MS, BookingService } from "../booking/booking.service";
import { PrismaService } from "../prisma";
import {
  SANDBOX_API,
  decideCheckout,
  isSandboxWebhookIp,
  mayaSandboxEnabled,
  readNotice,
  readRemoteCheckout,
  sandboxPageUrl,
  toCentavos,
  type MayaNotice,
} from "./maya.rules";

class SessionChanged extends Error {}

function buyerFrom(fullName: string | null, email: string) {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  return {
    firstName: (parts[0] || email.split("@")[0] || "Member").slice(0, 50),
    lastName: (parts.slice(1).join(" ") || "Member").slice(0, 50),
    email,
  };
}

function basic(key: string) {
  return `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

function keys() {
  const publicKey = process.env.MAYA_PUBLIC_KEY?.trim() || "";
  const secretKey = process.env.MAYA_SECRET_KEY?.trim() || "";
  if (!mayaSandboxEnabled() || !publicKey || !secretKey) {
    throw new BadRequestException("Maya sandbox is not configured");
  }
  return { publicKey, secretKey };
}

function publicError(status: number, text: string, secrets: string[]) {
  if (secrets.some((secret) => secret && text.includes(secret))) return `Maya sandbox returned ${status}`;
  try {
    const json = JSON.parse(text) as { message?: unknown; error?: unknown };
    const message = typeof json.message === "string" ? json.message : typeof json.error === "string" ? json.error : "";
    if (message && message.length < 180 && !secrets.some((secret) => message.includes(secret))) return message;
  } catch {
    return `Maya sandbox returned ${status}`;
  }
  return `Maya sandbox returned ${status}`;
}

@Injectable()
export class MayaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
  ) {}

  async startMembership(memberId: string, planId: string, originHeader?: string) {
    keys();
    const [plan, profile, waiting] = await Promise.all([
      this.prisma.membershipPlan.findFirst({ where: { id: planId, isActive: true } }),
      this.prisma.profile.findUnique({ where: { id: memberId } }),
      this.prisma.membership.findFirst({ where: { memberId, status: "pending" } }),
    ]);
    if (!plan) throw new BadRequestException("That package is not available");
    if (!profile) throw new BadRequestException("Member not found");
    if (waiting && (waiting.proofStoragePath || waiting.planId !== plan.id)) {
      throw new BadRequestException("You already have a membership payment waiting for review");
    }
    const reference = randomUUID().replace(/-/g, "");
    const checkout = await this.createCheckout({
      amount: plan.pricePhp,
      name: plan.name,
      reference,
      buyer: buyerFrom(profile.fullName, profile.email),
      returnUrl: `${this.returnOrigin(originHeader)}/member/pay/maya/${reference}`,
    });
    await this.prisma.$transaction(async (tx) => {
      const pending = await tx.membership.findFirst({ where: { memberId, status: "pending" } });
      if (pending && (pending.proofStoragePath || pending.planId !== plan.id)) {
        throw new BadRequestException("You already have a membership payment waiting for review");
      }
      const now = new Date();
      const membership = pending || await tx.membership.create({
        data: {
          memberId,
          planId: plan.id,
          startsAt: now,
          endsAt: now,
          status: "pending",
          reference,
        },
      });
      if (pending) {
        await tx.membership.update({ where: { id: pending.id }, data: { reference } });
      }
      await tx.mayaCheckout.create({
        data: {
          purpose: "membership",
          memberId,
          membershipId: membership.id,
          checkoutId: checkout.checkoutId,
          requestReference: reference,
          amountPhp: checkout.amount,
          status: "pending",
        },
      });
    });
    return { redirectUrl: checkout.redirectUrl };
  }

  async startSession(memberId: string, appointmentId: string, originHeader?: string) {
    keys();
    await this.booking.expireStaleHolds();
    const [appt, settings, profile] = await Promise.all([
      this.prisma.appointment.findUnique({
        where: { id: appointmentId },
        include: { payment: true, trainer: { include: { profile: true } } },
      }),
      this.prisma.gymSettings.findUniqueOrThrow({ where: { id: "default" } }),
      this.prisma.profile.findUnique({ where: { id: memberId } }),
    ]);
    if (!appt || appt.memberId !== memberId) throw new ForbiddenException();
    if (!profile) throw new BadRequestException("Member not found");
    if (appt.status !== "awaiting_payment" || !appt.payment || appt.payment.status !== "awaiting_payment") {
      throw new BadRequestException("This booking is not awaiting payment");
    }
    const reference = randomUUID().replace(/-/g, "");
    const trainerName = appt.trainer.profile.fullName || "your trainer";
    const checkout = await this.createCheckout({
      amount: settings.sessionFeePhp,
      name: `Session with ${trainerName}`,
      reference,
      buyer: buyerFrom(profile.fullName, profile.email),
      returnUrl: `${this.returnOrigin(originHeader)}/member/pay/maya/${reference}`,
    });
    const paymentId = appt.payment.id;
    await this.prisma.$transaction(async (tx) => {
      const paymentUpdated = await tx.payment.updateMany({
        where: { id: paymentId, status: "awaiting_payment" },
        data: { amountPhp: checkout.amount },
      });
      const holdUpdated = await tx.appointment.updateMany({
        where: { id: appt.id, memberId, status: "awaiting_payment" },
        data: { holdExpiresAt: new Date(Date.now() + HOLD_MS) },
      });
      if (paymentUpdated.count !== 1 || holdUpdated.count !== 1) {
        throw new BadRequestException("This booking is not awaiting payment");
      }
      await tx.mayaCheckout.create({
        data: {
          purpose: "session",
          memberId,
          paymentId,
          checkoutId: checkout.checkoutId,
          requestReference: reference,
          amountPhp: checkout.amount,
          status: "pending",
        },
      });
    });
    return { redirectUrl: checkout.redirectUrl };
  }

  async statusForMember(memberId: string, reference: string) {
    if (!/^[a-f0-9]{32}$/.test(reference)) throw new NotFoundException("Payment not found");
    const row = await this.prisma.mayaCheckout.findFirst({
      where: { requestReference: reference, memberId },
    });
    if (!row) throw new NotFoundException("Payment not found");
    const current = row.status === "pending" ? await this.confirmFromMaya(row) : row;
    return {
      purpose: current.purpose,
      status: current.status,
      applied: current.applied,
      amountPhp: current.amountPhp,
      requestReference: current.requestReference,
    };
  }

  async syncPending() {
    if (!mayaSandboxEnabled()) return;
    const rows = await this.prisma.mayaCheckout.findMany({
      where: { status: "pending" },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    for (const row of rows) await this.confirmFromMaya(row);
  }

  async handleWebhook(address: string, body: unknown) {
    if (!mayaSandboxEnabled() || !isSandboxWebhookIp(address)) return { ok: true };
    const notice = readNotice(body);
    const row = notice.checkoutId
      ? await this.prisma.mayaCheckout.findUnique({ where: { checkoutId: notice.checkoutId } })
      : notice.requestReference
        ? await this.prisma.mayaCheckout.findUnique({ where: { requestReference: notice.requestReference } })
        : null;
    if (!row || row.status !== "pending") return { ok: true };
    const remote = await this.retrieve(row.checkoutId);
    const decision = decideCheckout({
      storedCheckoutId: row.checkoutId,
      storedReference: row.requestReference,
      storedAmount: row.amountPhp,
      notice,
      remote,
    });
    if (decision === "pay") {
      await this.applyPaid(row.id);
      return { ok: true };
    }
    if (decision === "failed" || decision === "expired" || decision === "cancelled") {
      await this.prisma.mayaCheckout.updateMany({
        where: { id: row.id, status: "pending" },
        data: { status: decision },
      });
    }
    return { ok: true };
  }

  private returnOrigin(originHeader?: string) {
    const allowed = (process.env.CORS_ORIGIN || "http://127.0.0.1:4173,http://localhost:4173")
      .split(",")
      .map((item) => item.trim().replace(/\/$/, ""))
      .filter(Boolean);
    const origin = (originHeader || "").replace(/\/$/, "");
    return allowed.includes(origin) ? origin : (allowed[0] || "http://127.0.0.1:4173");
  }

  private async createCheckout(input: {
    amount: Prisma.Decimal | number | string;
    name: string;
    reference: string;
    buyer: { firstName: string; lastName: string; email: string };
    returnUrl: string;
  }) {
    const { publicKey, secretKey } = keys();
    const cents = toCentavos(input.amount);
    if (cents === null || cents <= 0) throw new BadRequestException("This payment has no amount");
    const value = Number((cents / 100).toFixed(2));
    const payload = {
      totalAmount: { value, currency: "PHP" },
      buyer: {
        firstName: input.buyer.firstName,
        lastName: input.buyer.lastName,
        contact: { email: input.buyer.email },
      },
      items: [{
        name: input.name.slice(0, 80),
        quantity: 1,
        totalAmount: { value, currency: "PHP" },
      }],
      redirectUrl: {
        success: input.returnUrl,
        failure: input.returnUrl,
        cancel: input.returnUrl,
      },
      requestReferenceNumber: input.reference,
    };
    const res = await fetch(`${SANDBOX_API}/checkout/v1/checkouts`, {
      method: "POST",
      headers: {
        Authorization: basic(publicKey),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    if (!res.ok) throw new BadRequestException(publicError(res.status, text, [publicKey, secretKey]));
    let json: { checkoutId?: unknown; redirectUrl?: unknown };
    try {
      json = JSON.parse(text) as { checkoutId?: unknown; redirectUrl?: unknown };
    } catch {
      throw new BadRequestException("Maya sandbox did not start the checkout");
    }
    const checkoutId = typeof json.checkoutId === "string" ? json.checkoutId : "";
    const redirectUrl = typeof json.redirectUrl === "string" ? sandboxPageUrl(json.redirectUrl) : null;
    if (!checkoutId || !redirectUrl) throw new BadRequestException("Maya sandbox did not start the checkout");
    return { checkoutId, redirectUrl, amount: new Prisma.Decimal((cents / 100).toFixed(2)) };
  }

  private async confirmFromMaya(row: { id: string; checkoutId: string; requestReference: string; amountPhp: Prisma.Decimal; status: string; purpose: string; applied: boolean; memberId: string }) {
    const remote = await this.retrieve(row.checkoutId);
    const decision = decideCheckout({
      storedCheckoutId: row.checkoutId,
      storedReference: row.requestReference,
      storedAmount: row.amountPhp,
      notice: {
        checkoutId: row.checkoutId,
        requestReference: row.requestReference,
        amount: row.amountPhp,
        outcome: remote?.outcome || "pending",
      },
      remote,
    });
    if (decision === "pay") await this.applyPaid(row.id);
    else if (decision === "failed" || decision === "expired" || decision === "cancelled") {
      await this.prisma.mayaCheckout.updateMany({
        where: { id: row.id, status: "pending" },
        data: { status: decision },
      });
    }
    return this.prisma.mayaCheckout.findUniqueOrThrow({ where: { id: row.id } });
  }

  private async retrieve(checkoutId: string): Promise<MayaNotice | null> {
    const { publicKey, secretKey } = keys();
    const res = await fetch(`${SANDBOX_API}/checkout/v1/checkouts/${encodeURIComponent(checkoutId)}`, {
      headers: { Authorization: basic(secretKey) },
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    if (!res.ok || text.includes(secretKey) || text.includes(publicKey)) return null;
    try {
      return readRemoteCheckout(JSON.parse(text));
    } catch {
      return null;
    }
  }

  private async applyPaid(id: string) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.mayaCheckout.findUnique({ where: { id } });
        if (!current || current.status !== "pending") return;
        const applied = current.purpose === "membership"
          ? await this.applyMembership(tx, current.membershipId, current.requestReference)
          : await this.applySession(tx, current.paymentId, current.requestReference);
        await tx.mayaCheckout.update({
          where: { id },
          data: { status: "paid", applied },
        });
      });
    } catch (error) {
      if (!(error instanceof SessionChanged)) throw error;
      await this.prisma.mayaCheckout.updateMany({
        where: { id, status: "pending" },
        data: { status: "paid", applied: false },
      });
    }
  }

  private async applyMembership(tx: Prisma.TransactionClient, membershipId: string | null, requestReference: string) {
    if (!membershipId) return false;
    const membership = await tx.membership.findUnique({ where: { id: membershipId }, include: { plan: true } });
    if (!membership || membership.status !== "pending") return false;
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + membership.plan.durationDays * 24 * 60 * 60 * 1000);
    await tx.membership.updateMany({
      where: { memberId: membership.memberId, status: "active" },
      data: { status: "cancelled" },
    });
    const updated = await tx.membership.updateMany({
      where: { id: membership.id, status: "pending" },
      data: {
        status: "active",
        startsAt,
        endsAt,
        reviewedAt: new Date(),
        reviewedById: null,
        rejectReason: null,
        reference: requestReference,
      },
    });
    return updated.count === 1;
  }

  private async applySession(tx: Prisma.TransactionClient, paymentId: string | null, requestReference: string) {
    if (!paymentId) return false;
    const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { appointment: true } });
    if (!payment || payment.status !== "awaiting_payment" || payment.appointment.status !== "awaiting_payment") return false;
    const paid = await tx.payment.updateMany({
      where: { id: payment.id, status: "awaiting_payment" },
      data: { status: "verified", verifiedAt: new Date(), reference: requestReference },
    });
    const booked = await tx.appointment.updateMany({
      where: { id: payment.appointmentId, status: "awaiting_payment" },
      data: { status: "paid", holdExpiresAt: null },
    });
    if (paid.count !== 1 || booked.count !== 1) throw new SessionChanged();
    return true;
  }
}
