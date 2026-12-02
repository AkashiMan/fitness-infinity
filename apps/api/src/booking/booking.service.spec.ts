import { BadRequestException, ConflictException, ValidationPipe } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { CancelSessionDto } from "./cancellation";
import { splitEmergencyFee } from "./cancellation";
import { BookingService, earliestBookableAt } from "./booking.service";

const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true });

function prismaMock() {
  const prisma = {
    appointment: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    membership: { findFirst: vi.fn() },
    trainerAvailability: { findFirst: vi.fn(), findMany: vi.fn() },
    trainerBlockedSlot: { findFirst: vi.fn(), findMany: vi.fn() },
    profile: { findUniqueOrThrow: vi.fn() },
    gymSettings: { findUniqueOrThrow: vi.fn() },
    payment: { findUnique: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
    refund: { create: vi.fn(), update: vi.fn() },
    cancellationRequest: { create: vi.fn(), findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn() },
    trainer: { findUnique: vi.fn() },
    $queryRaw: vi.fn().mockResolvedValue([{ id: "t1" }]),
    $transaction: vi.fn(),
  };
  prisma.$transaction.mockImplementation(async (ops: unknown) => {
    if (typeof ops === "function") return (ops as (client: typeof prisma) => unknown)(prisma);
    return ops;
  });
  return prisma;
}

describe("BookingService rules", () => {
  it("opens booking on the Manila day two days from now", () => {
    const now = new Date("2026-11-16T13:19:00.000Z");
    expect(earliestBookableAt(now).toISOString()).toBe("2026-11-17T16:00:00.000Z");
    expect(new Date("2026-11-17T01:00:00.000Z").getTime()).toBeLessThan(earliestBookableAt(now).getTime());
    expect(new Date("2026-11-18T00:00:00.000Z").getTime()).toBeGreaterThanOrEqual(earliestBookableAt(now).getTime());
  });

  let prisma: ReturnType<typeof prismaMock>;
  let service: BookingService;

  beforeEach(() => {
    prisma = prismaMock();
    service = new BookingService(prisma as never);
    prisma.appointment.findMany.mockResolvedValue([]);
    prisma.gymSettings.findUniqueOrThrow.mockResolvedValue({
      cancellationRefundHours: 24,
      noShowRefundPercent: 25,
      emergencyTrainerSharePercent: 0,
    });
    prisma.trainerBlockedSlot.findMany.mockResolvedValue([]);
  });

  it("rejects booking without an active membership", async () => {
    prisma.membership.findFirst.mockResolvedValue(null);
    await expect(service.assertCanBook("member-1")).rejects.toThrow(/active membership/i);
  });

  it("rejects a second open session request", async () => {
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue({ id: "hold", status: "paid" });
    await expect(service.assertCanBook("member-1")).rejects.toThrow(/waiting for your trainer/i);
    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: {
        memberId: "member-1",
        status: { in: ["awaiting_payment", "verifying", "paid"] },
      },
    });
  });

  it("allows another request after the trainer accepts or the session is finished", async () => {
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue(null);
    await expect(service.assertCanBook("member-1")).resolves.toBeUndefined();
    const query = prisma.appointment.findFirst.mock.calls[0][0] as { where: { status: { in: string[] } } };
    expect(query.where.status.in).not.toContain("approved");
    expect(query.where.status.in).not.toContain("completed");
  });

  it("turns a simultaneous second request into the same waiting message", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    startsAt.setUTCMinutes(0, 0, 0);
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue(null);
    prisma.profile.findUniqueOrThrow.mockResolvedValue({ id: "m1", chosenTrainerId: "t1", goal: "Strength" });
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1", isActive: true });
    prisma.trainerAvailability.findFirst.mockResolvedValue({ id: "w1" });
    prisma.gymSettings.findUniqueOrThrow.mockResolvedValue({ sessionFeePhp: 50 });
    prisma.appointment.create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("conflict", { code: "P2002", clientVersion: "test" }));
    await expect(service.book("m1", undefined, startsAt, "Training", 1)).rejects.toThrow(/waiting for your trainer/i);
  });

  it("returns 409 when the slot index rejects the second booking", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    startsAt.setUTCMinutes(0, 0, 0);
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue(null);
    prisma.profile.findUniqueOrThrow.mockResolvedValue({ id: "m1", chosenTrainerId: "t1", goal: "Strength" });
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1", isActive: true });
    prisma.trainerAvailability.findFirst.mockResolvedValue({ id: "w1" });
    prisma.gymSettings.findUniqueOrThrow.mockResolvedValue({ sessionFeePhp: 50 });
    let created = 0;
    prisma.appointment.create.mockImplementation(async () => {
      created += 1;
      if (created === 1) return { id: "a1" };
      throw new Prisma.PrismaClientKnownRequestError("conflict", {
        code: "P2002",
        clientVersion: "test",
        meta: { target: "appointments_one_slot_per_trainer" },
      });
    });
    const [first, second] = await Promise.allSettled([
      service.book("m1", undefined, startsAt, "Training", 1),
      service.book("m1", undefined, startsAt, "Training", 1),
    ]);
    const successes = [first, second].filter((row) => row.status === "fulfilled");
    const failures = [first, second].filter((row) => row.status === "rejected");
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    const error = (failures[0] as PromiseRejectedResult).reason as ConflictException;
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getStatus()).toBe(409);
    expect(error.message).toMatch(/just taken/);
  });

  it("returns 409 when PostgreSQL wraps an exclusion violation", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    startsAt.setUTCMinutes(0, 0, 0);
    const overlap = new Prisma.PrismaClientKnownRequestError("exclusion", {
      code: "P2004",
      clientVersion: "test",
      meta: {
        driverAdapterError: {
          cause: {
            originalCode: "23P01",
            constraint: { name: "appointments_no_overlapping_time" },
          },
        },
      },
    });
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue(null);
    prisma.profile.findUniqueOrThrow.mockResolvedValue({ id: "m1", chosenTrainerId: "t1", goal: "Strength" });
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1", isActive: true });
    prisma.trainerAvailability.findFirst.mockResolvedValue({ id: "w1" });
    prisma.gymSettings.findUniqueOrThrow.mockResolvedValue({ sessionFeePhp: 50 });
    prisma.appointment.create.mockRejectedValue(overlap);
    await expect(service.book("m1", undefined, startsAt, "Training", 1)).rejects.toMatchObject({
      status: 409,
      message: "That time was just taken. Please pick another slot.",
    });

    const current = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);
    const next = new Date(current.getTime() + 24 * 60 * 60 * 1000);
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      memberId: "m1",
      trainerId: "t1",
      status: "approved",
      startsAt: current,
      endsAt: new Date(current.getTime() + 60 * 60 * 1000),
    });
    prisma.appointment.update.mockRejectedValue(overlap);
    await expect(service.reschedule("m1", "a1", next)).rejects.toMatchObject({
      status: 409,
      message: "That time was just taken. Please pick another slot.",
    });
  });

  it("expires stale unpaid holds", async () => {
    prisma.appointment.findMany.mockResolvedValue([
      { id: "a1", payment: { id: "p1" } },
    ]);
    prisma.appointment.update.mockResolvedValue({});
    prisma.payment.update.mockResolvedValue({});
    const n = await service.expireStaleHolds(new Date());
    expect(n).toBe(1);
    expect(prisma.appointment.update).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: { status: "expired" },
    });
  });

  it("queues a full refund when cancelling 24h+ after verified payment", async () => {
    const startsAt = new Date(Date.now() + 26 * 60 * 60 * 1000);
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      memberId: "m1",
      status: "approved",
      startsAt,
      payment: { id: "p1", status: "verified", amountPhp: 500, refund: null },
    });
    prisma.appointment.findUniqueOrThrow.mockResolvedValue({ id: "a1" });
    await service.cancelByMember("m1", "a1", { reason: "Schedule changed" });
    expect(prisma.refund.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentId: "p1",
        reason: expect.stringMatching(/24 hours/),
      }),
    });
  });

  it("does not refund a late cancellation", async () => {
    const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      memberId: "m1",
      status: "approved",
      startsAt,
      payment: { id: "p1", status: "verified", amountPhp: 500, refund: null },
    });
    prisma.appointment.findUniqueOrThrow.mockResolvedValue({ id: "a1" });
    await service.cancelByMember("m1", "a1", { reason: "Running late today" });
    expect(prisma.refund.create).not.toHaveBeenCalled();
  });

  it("rejects a missing or short cancellation reason", async () => {
    await expect(service.cancelByMember("m1", "a1", { reason: "no" })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.cancelByMember("m1", "a1", { reason: "   " })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.appointment.update).not.toHaveBeenCalled();
  });

  it("splits an emergency fee to the centavo, including 0 and 100 percent", () => {
    expect(splitEmergencyFee(50, 0)).toEqual({ trainerSharePhp: 0, refundAmountPhp: 50 });
    expect(splitEmergencyFee(50, 100)).toEqual({ trainerSharePhp: 50, refundAmountPhp: 0 });
    expect(splitEmergencyFee(50, 33)).toEqual({ trainerSharePhp: 16.5, refundAmountPhp: 33.5 });
    expect(splitEmergencyFee(10.01, 1)).toEqual({ trainerSharePhp: 0.1, refundAmountPhp: 9.91 });
  });

  it("stores the server split and ignores a client amount", async () => {
    const startsAt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    prisma.gymSettings.findUniqueOrThrow.mockResolvedValue({
      cancellationRefundHours: 24,
      noShowRefundPercent: 25,
      emergencyTrainerSharePercent: 40,
    });
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      memberId: "m1",
      status: "approved",
      startsAt,
      payment: { id: "p1", status: "verified", amountPhp: 50, refund: null },
    });
    prisma.appointment.findUniqueOrThrow.mockResolvedValue({ id: "a1" });
    await service.cancelByMember("m1", "a1", { reason: "Family emergency", emergency: true });
    expect(prisma.refund.create).not.toHaveBeenCalled();
    expect(prisma.cancellationRequest.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        trainerSharePercent: 40,
        trainerSharePhp: 20,
        refundAmountPhp: 30,
      }),
    });
  });

  it("does nothing when an emergency request is approved twice", async () => {
    const pending = {
      id: "c1",
      status: "pending",
      trainerSharePercent: 40,
      refundAmountPhp: 1,
      trainerSharePhp: 999,
      appointment: { payment: { id: "p1", amountPhp: 50, refund: null } },
    };
    prisma.cancellationRequest.findUnique.mockResolvedValueOnce(pending);
    prisma.cancellationRequest.findUniqueOrThrow.mockResolvedValue({ id: "c1", status: "approved" });
    await service.approveCancellation("admin", "c1");
    expect(prisma.refund.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ amountPhp: 30, reason: "Emergency cancellation" }),
    });
    prisma.cancellationRequest.findUnique.mockResolvedValueOnce({ ...pending, status: "approved" });
    await service.approveCancellation("admin", "c1");
    expect(prisma.refund.create).toHaveBeenCalledTimes(1);
  });

  it("rejects a client amount on the cancel body", async () => {
    await expect(pipe.transform(
      { reason: "Family emergency", emergency: true, refundAmountPhp: 1, trainerSharePhp: 49 },
      { type: "body", metatype: CancelSessionDto },
    )).rejects.toThrow();
    const body = await pipe.transform(
      { reason: "  Family emergency  ", emergency: true },
      { type: "body", metatype: CancelSessionDto },
    );
    expect(body).toEqual({ reason: "Family emergency", emergency: true });
  });

  it("keeps a waiting session from being moved or cancelled by the member", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      memberId: "m1",
      trainerId: "t1",
      status: "verifying",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * 60 * 1000),
      payment: { id: "p1", status: "verifying", amountPhp: 500, refund: null },
    });
    await expect(service.reschedule("m1", "a1", new Date(startsAt.getTime() + 24 * 60 * 60 * 1000))).rejects.toThrow(/waiting for trainer approval/i);
    await expect(service.cancelByMember("m1", "a1", { reason: "Changed my mind" })).rejects.toThrow(/waiting for trainer approval/i);
    expect(prisma.appointment.update).not.toHaveBeenCalled();
  });

  it("refuses to complete a session before it ends", async () => {
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1" });
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      trainerId: "t1",
      status: "approved",
      endsAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    await expect(service.complete("profile-1", "a1")).rejects.toThrow(/after it has ended/i);
    expect(prisma.appointment.update).not.toHaveBeenCalled();
  });

  it("completes a session after it has ended", async () => {
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1" });
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      trainerId: "t1",
      status: "approved",
      endsAt: new Date(Date.now() - 1000),
    });
    prisma.appointment.update.mockResolvedValue({ id: "a1" });
    await service.complete("profile-1", "a1");
    expect(prisma.appointment.update).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: expect.objectContaining({ status: "completed" }),
      include: { payment: true, member: true },
    });
  });

  it("queues a 25% refund on no-show after the session elapsed", async () => {
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1" });
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      trainerId: "t1",
      status: "approved",
      endsAt: new Date(Date.now() - 1000),
      payment: { id: "p1", amountPhp: 500, refund: null },
    });
    prisma.appointment.findUniqueOrThrow.mockResolvedValue({ id: "a1" });
    await service.markNoShow("profile-1", "a1");
    expect(prisma.refund.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        paymentId: "p1",
        amountPhp: 125,
        reason: expect.stringMatching(/25%/),
      }),
    });
  });

  it("lets a trainer cancel only their own session", async () => {
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1" });
    prisma.appointment.findUnique.mockResolvedValueOnce({
      id: "a1",
      trainerId: "other",
      memberId: "m1",
    });
    await expect(service.cancelByTrainer("profile-1", "a1")).rejects.toThrow(/cannot access|Forbidden/i);

    const startsAt = new Date(Date.now() + 26 * 60 * 60 * 1000);
    prisma.appointment.findUnique.mockResolvedValueOnce({
      id: "a1",
      trainerId: "t1",
      memberId: "m1",
      status: "approved",
      startsAt,
      payment: { id: "p1", status: "verified", amountPhp: 500, refund: null },
    });
    prisma.appointment.findUniqueOrThrow.mockResolvedValue({ id: "a1" });
    await service.cancelByTrainer("profile-1", "a1");
    expect(prisma.appointment.update).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: expect.objectContaining({ status: "cancelled" }),
    });
  });

  it("requires a written reason when a trainer rejects a submitted session", async () => {
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1" });
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      trainerId: "t1",
      status: "verifying",
      payment: { id: "p1", status: "verifying" },
    });
    await expect(service.reviewSessionPayment("p", "a1", false, "no")).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.payment.update).not.toHaveBeenCalled();

    await service.reviewSessionPayment("p", "a1", false, "  The proof is unclear  ");
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: expect.objectContaining({ status: "rejected", rejectReason: "The proof is unclear" }),
    });
    expect(prisma.appointment.update).toHaveBeenCalledWith({
      where: { id: "a1" },
      data: expect.objectContaining({ status: "cancelled", cancelledBy: "trainer", cancelReason: "The proof is unclear" }),
    });
  });

  it("blocks trainer approval unless payment is verified", async () => {
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1" });
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      trainerId: "t1",
      status: "verifying",
      payment: { status: "verifying" },
    });
    await expect(service.approveByTrainer("p", "a1", true)).rejects.toThrow(/verified paid/i);
  });

  it("charges the hourly fee for the hours that fit the trainer window", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    startsAt.setUTCMinutes(0, 0, 0);
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue(null);
    prisma.profile.findUniqueOrThrow.mockResolvedValue({ id: "m1", chosenTrainerId: "t1", goal: "Strength" });
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1", isActive: true });
    prisma.trainerAvailability.findFirst.mockResolvedValue({ id: "w1" });
    prisma.gymSettings.findUniqueOrThrow.mockResolvedValue({
      sessionFeePhp: 50,
      cancellationRefundHours: 24,
      noShowRefundPercent: 25,
      emergencyTrainerSharePercent: 0,
    });
    prisma.appointment.create.mockResolvedValue({ id: "a1" });
    await service.book("m1", undefined, startsAt, "Training", 3);
    const created = prisma.appointment.create.mock.calls[0][0] as {
      data: { endsAt: Date; payment: { create: { amountPhp: { toString(): string } } } };
    };
    expect(created.data.endsAt.toISOString()).toBe(new Date(startsAt.getTime() + 3 * 60 * 60 * 1000).toISOString());
    expect(created.data.payment.create.amountPhp.toString()).toBe("150");
  });

  it("rejects a range that runs through a blocked hour", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    startsAt.setUTCMinutes(0, 0, 0);
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue(null);
    prisma.profile.findUniqueOrThrow.mockResolvedValue({ id: "m1", chosenTrainerId: "t1", goal: "Strength" });
    prisma.trainer.findUnique.mockResolvedValue({ id: "t1", isActive: true });
    prisma.trainerBlockedSlot.findMany.mockResolvedValue([{ startsAt: new Date(startsAt.getTime() + 60 * 60 * 1000) }]);
    await expect(service.book("m1", undefined, startsAt, "Training", 3)).rejects.toThrow(/blocked/i);
    expect(prisma.appointment.create).not.toHaveBeenCalled();
  });

  it("keeps the booked length when a session is moved", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const endsAt = new Date(startsAt.getTime() + 3 * 60 * 60 * 1000);
    const next = new Date(startsAt.getTime() + 24 * 60 * 60 * 1000);
    prisma.appointment.findUnique.mockResolvedValue({
      id: "a1",
      memberId: "m1",
      trainerId: "t1",
      status: "approved",
      startsAt,
      endsAt,
    });
    prisma.appointment.findFirst.mockResolvedValue(null);
    prisma.trainerAvailability.findFirst.mockResolvedValue({ id: "w1" });
    prisma.appointment.update.mockResolvedValue({ id: "a1" });
    await service.reschedule("m1", "a1", next);
    const moved = prisma.appointment.update.mock.calls[0][0] as { data: { endsAt: Date } };
    expect(moved.data.endsAt.toISOString()).toBe(new Date(next.getTime() + 3 * 60 * 60 * 1000).toISOString());
  });

  it("skips a blocked start when listing slots", async () => {
    const from = new Date(Date.now() + 2 * 60 * 60 * 1000);
    from.setUTCMinutes(0, 0, 0);
    const to = new Date(from.getTime() + 2 * 60 * 60 * 1000);
    const openStart = new Date(from.getTime() + 60 * 60 * 1000);
    prisma.trainerAvailability.findMany.mockResolvedValue([
      { startsAt: from, endsAt: to },
    ]);
    prisma.trainerBlockedSlot.findMany.mockResolvedValue([{ startsAt: from }]);
    const slots = await service.listSlots("t", from, to);
    expect(slots).toEqual([
      {
        startsAt: openStart.toISOString(),
        endsAt: to.toISOString(),
      },
    ]);
  });
});
