import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { RoleChangeService } from "./role-change.service";

function actor(role: "super_admin" | "admin" = "super_admin") {
  return { id: "actor-1", email: "admin@gym.test", role, fullName: "Sam" };
}

function prismaMock() {
  const prisma = {
    profile: {
      findUnique: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    appointment: { findMany: vi.fn() },
    roleChange: { create: vi.fn(), findMany: vi.fn() },
  };
  return {
    ...prisma,
    $transaction: vi.fn(async (run: (tx: typeof prisma) => Promise<unknown>) => run(prisma)),
  };
}

describe("role changes", () => {
  it("refuses a regular admin", async () => {
    const service = new RoleChangeService(prismaMock() as never);
    await expect(service.change(actor("admin"), "user-1", "trainer")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("refuses a super admin changing their own role", async () => {
    const service = new RoleChangeService(prismaMock() as never);
    await expect(service.change(actor(), "actor-1", "admin")).rejects.toThrow(/own role/i);
  });

  it("refuses the last super admin", async () => {
    const prisma = prismaMock();
    prisma.profile.findUnique.mockResolvedValue({ id: "other", role: "super_admin", trainer: null });
    prisma.profile.count.mockResolvedValue(1);
    const service = new RoleChangeService(prisma as never);
    await expect(service.change(actor(), "other", "admin")).rejects.toThrow(/last super admin/i);
    expect(prisma.profile.update).not.toHaveBeenCalled();
  });

  it("refuses another super admin when more than one remains", async () => {
    const prisma = prismaMock();
    prisma.profile.findUnique.mockResolvedValue({ id: "other", role: "super_admin", trainer: null });
    prisma.profile.count.mockResolvedValue(2);
    const service = new RoleChangeService(prisma as never);
    await expect(service.change(actor(), "other", "member")).rejects.toThrow(/another super admin/i);
  });

  it("lists upcoming appointments and does not change a busy trainer", async () => {
    const prisma = prismaMock();
    prisma.profile.findUnique.mockResolvedValue({ id: "user-1", role: "trainer", trainer: { id: "trainer-1" } });
    prisma.appointment.findMany.mockResolvedValue([
      { startsAt: new Date("2026-12-01T02:00:00.000Z"), member: { fullName: "Ana Cruz" } },
    ]);
    const service = new RoleChangeService(prisma as never);
    try {
      await service.change(actor(), "user-1", "member");
      expect.fail("expected the change to be refused");
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      const body = (error as BadRequestException).getResponse() as { appointments: { memberName: string; startsAt: string }[] };
      expect(body.appointments).toEqual([
        { memberName: "Ana Cruz", startsAt: "2026-12-01T02:00:00.000Z" },
      ]);
    }
    expect(prisma.profile.update).not.toHaveBeenCalled();
    expect(prisma.roleChange.create).not.toHaveBeenCalled();
  });

  it("writes an audit row and sets trainer without deleting records", async () => {
    const prisma = prismaMock();
    prisma.profile.findUnique.mockResolvedValue({ id: "user-1", role: "member", trainer: null });
    prisma.profile.update.mockResolvedValue({ id: "user-1", role: "trainer" });
    const service = new RoleChangeService(prisma as never);
    await service.change(actor(), "user-1", "trainer");
    expect(prisma.profile.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "user-1" },
      data: { role: "trainer" },
    }));
    expect(prisma.roleChange.create).toHaveBeenCalledWith({
      data: { userId: "user-1", oldRole: "member", newRole: "trainer", changedById: "actor-1" },
    });
    expect(prisma.profile.update).toHaveBeenCalledTimes(1);
  });
});
