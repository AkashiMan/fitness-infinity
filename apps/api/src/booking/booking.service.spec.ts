import { describe, expect, it, vi, beforeEach } from "vitest";
import { BookingService, earliestBookableAt } from "./booking.service";

function prismaMock() {
  return {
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
    trainer: { findUnique: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  };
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
    });
    prisma.trainerBlockedSlot.findMany.mockResolvedValue([]);
  });

  it("rejects booking without an active membership", async () => {
    prisma.membership.findFirst.mockResolvedValue(null);
    await expect(service.assertCanBook("member-1")).rejects.toThrow(/active membership/i);
  });

  it("rejects a second unpaid hold", async () => {
    prisma.membership.findFirst.mockResolvedValue({ id: "m1" });
    prisma.appointment.findFirst.mockResolvedValue({ id: "hold" });
    await expect(service.assertCanBook("member-1")).rejects.toThrow(/unpaid or unverified/i);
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
      status: "paid",
      startsAt,
      payment: { id: "p1", status: "verified", amountPhp: 500, refund: null },
    });
    prisma.appointment.findUniqueOrThrow.mockResolvedValue({ id: "a1" });
    await service.cancelByMember("m1", "a1");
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
      status: "paid",
      startsAt,
      payment: { id: "p1", status: "verified", amountPhp: 500, refund: null },
    });
    prisma.appointment.findUniqueOrThrow.mockResolvedValue({ id: "a1" });
    await service.cancelByMember("m1", "a1");
    expect(prisma.refund.create).not.toHaveBeenCalled();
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
    prisma.appointment.findUnique
      .mockResolvedValueOnce({ id: "a1", trainerId: "t1", memberId: "m1" })
      .mockResolvedValueOnce({
        id: "a1",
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
