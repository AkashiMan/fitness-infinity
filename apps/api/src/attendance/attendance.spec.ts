import { ForbiddenException, HttpException, NotFoundException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { manilaDay } from "../reports/range";
import { AttendanceService, planAllowsMemberScan } from "./attendance.service";
import { consumeAttendanceToken, readAttendanceToken, resetAttendanceTokenLimit, signAttendanceToken } from "./token";

const actor = { id: "admin-1", email: "admin@gym.test", role: "admin" as const, fullName: "Sam" };

describe("attendance tokens", () => {
  const secret = "test-secret";
  const now = 1_700_000_000_000;

  it("signs a token that does not contain the raw member id in the clear", () => {
    const { token, expiresAt } = signAttendanceToken("member-1", secret, now);
    expect(token.includes("member-1")).toBe(false);
    expect(readAttendanceToken(token, secret, now)).toEqual({ ok: true, memberId: "member-1" });
    expect(new Date(expiresAt).getTime() - now).toBe(60_000);
  });

  it("rejects an expired token", () => {
    const { token } = signAttendanceToken("member-1", secret, now);
    expect(readAttendanceToken(token, secret, now + 60_000)).toEqual({ ok: false, code: "expired" });
  });

  it("rejects a token that was already used at the front desk", () => {
    resetAttendanceTokenLimit();
    const { token } = signAttendanceToken("member-1", secret, now);
    expect(consumeAttendanceToken(token, secret, now)).toEqual({ ok: true, memberId: "member-1" });
    expect(consumeAttendanceToken(token, secret, now)).toEqual({ ok: false, code: "reused" });
    expect(readAttendanceToken(token, secret, now)).toEqual({ ok: true, memberId: "member-1" });
  });

  it("rejects a tampered token", () => {
    const { token } = signAttendanceToken("member-1", secret, now);
    const flipped = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(readAttendanceToken(flipped, secret, now).ok).toBe(false);
    expect(readAttendanceToken(token, "other-secret", now)).toEqual({ ok: false, code: "invalid" });
  });
});

describe("front desk authorization", () => {
  it("rejects a visitor with no front-desk device", async () => {
    const prisma = { frontDeskDevice: { findUnique: vi.fn(), update: vi.fn() }, profile: { findUnique: vi.fn() } };
    const service = new AttendanceService(prisma as never);
    await expect(service.deskScan("a-member-qr-token", "")).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.frontDeskDevice.findUnique).not.toHaveBeenCalled();
    expect(prisma.profile.findUnique).not.toHaveBeenCalled();
  });

  it("rejects an unknown or revoked front-desk device", async () => {
    const unknown = { frontDeskDevice: { findUnique: vi.fn().mockResolvedValue(null), update: vi.fn() }, profile: { findUnique: vi.fn() } };
    await expect(new AttendanceService(unknown as never).deskScan("a-member-qr-token", "desk-token-that-is-long-enough")).rejects.toThrow("This device is not authorized for check-in.");
    expect(unknown.profile.findUnique).not.toHaveBeenCalled();

    const revoked = {
      frontDeskDevice: { findUnique: vi.fn().mockResolvedValue({ id: "desk-1", revokedAt: new Date() }), update: vi.fn() },
      profile: { findUnique: vi.fn() },
    };
    await expect(new AttendanceService(revoked as never).deskScan("a-member-qr-token", "desk-token-that-is-long-enough")).rejects.toThrow("This device is no longer authorized. Please contact the administrator.");
    expect(revoked.frontDeskDevice.update).not.toHaveBeenCalled();
    expect(revoked.profile.findUnique).not.toHaveBeenCalled();
  });

  it("reports a database connection failure instead of treating the device as revoked", async () => {
    const prisma = {
      frontDeskDevice: {
        findUnique: vi.fn().mockRejectedValue(new Error("timeout exceeded when trying to connect")),
        update: vi.fn(),
      },
      profile: { findUnique: vi.fn() },
    };
    const error = await new AttendanceService(prisma as never)
      .deskScan("a-member-qr-token", "desk-token-that-is-long-enough")
      .then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(503);
    expect((error as HttpException).message).toBe("timeout exceeded when trying to connect");
    expect(prisma.frontDeskDevice.update).not.toHaveBeenCalled();
    expect(prisma.profile.findUnique).not.toHaveBeenCalled();
  });

  it("saves revoked_at before reporting that a device was revoked", async () => {
    const revokedAt = new Date("2026-12-02T05:00:00.000Z");
    const prisma = {
      frontDeskDevice: {
        findUnique: vi.fn()
          .mockResolvedValueOnce({ id: "desk-1", revokedAt: null })
          .mockResolvedValueOnce({ revokedAt }),
        update: vi.fn().mockResolvedValue({ id: "desk-1", revokedAt }),
      },
    };
    await expect(new AttendanceService(prisma as never).revokeDeskDevice(actor, "desk-1")).resolves.toEqual({
      id: "desk-1",
      revoked: true,
      revokedAt: revokedAt.toISOString(),
    });
    expect(prisma.frontDeskDevice.update).toHaveBeenCalledWith({
      where: { id: "desk-1" },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it("does not report success when revoked_at was not saved", async () => {
    const prisma = {
      frontDeskDevice: {
        findUnique: vi.fn()
          .mockResolvedValueOnce({ id: "desk-1", revokedAt: null })
          .mockResolvedValueOnce({ revokedAt: null }),
        update: vi.fn().mockResolvedValue({ id: "desk-1" }),
      },
    };
    const error = await new AttendanceService(prisma as never)
      .revokeDeskDevice(actor, "desk-1")
      .then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).message).toBe("Revoke did not save revoked_at.");
  });

  it("returns the database error from a failed revoke", async () => {
    const prisma = {
      frontDeskDevice: {
        findUnique: vi.fn().mockResolvedValue({ id: "desk-1", revokedAt: null }),
        update: vi.fn().mockRejectedValue(Object.assign(new Error("Invalid `prisma.frontDeskDevice.update()` invocation"), {
          code: "P1001",
          cause: new Error("timeout exceeded when trying to connect"),
        })),
      },
    };
    const error = await new AttendanceService(prisma as never)
      .revokeDeskDevice(actor, "desk-1")
      .then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(503);
    expect((error as HttpException).message).toBe("timeout exceeded when trying to connect");
  });

  it("checks the member QR only after the front-desk device is authorized", async () => {
    const previous = process.env.ATTENDANCE_QR_SECRET;
    process.env.ATTENDANCE_QR_SECRET = "test-secret";
    try {
      const { token } = signAttendanceToken("member-1", "test-secret");
      const prisma = {
        frontDeskDevice: { findUnique: vi.fn().mockResolvedValue({ id: "desk-1", revokedAt: null }), update: vi.fn() },
        profile: { findUnique: vi.fn().mockResolvedValue(null) },
      };
      await expect(new AttendanceService(prisma as never).deskScan(token, "desk-token-that-is-long-enough")).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.frontDeskDevice.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "desk-1" } }));
      expect(prisma.profile.findUnique).toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.ATTENDANCE_QR_SECRET;
      else process.env.ATTENDANCE_QR_SECRET = previous;
    }
  });

  it("stores the front-desk device on a kiosk check-in and leaves a staff scan without one", async () => {
    const previous = process.env.ATTENDANCE_QR_SECRET;
    process.env.ATTENDANCE_QR_SECRET = "test-secret";
    try {
      const { token } = signAttendanceToken("member-1", "test-secret");
      const prisma = {
        frontDeskDevice: { findUnique: vi.fn().mockResolvedValue({ id: "desk-1", revokedAt: null }), update: vi.fn() },
        profile: { findUnique: vi.fn().mockResolvedValue({ id: "member-1", fullName: "Ana", email: "ana@gym.test", role: "member" }) },
        membership: { findFirst: vi.fn().mockResolvedValue(null) },
        attendance: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ membershipStatus: "No membership", checkedInAt: new Date("2026-12-02T01:00:00.000Z") }),
        },
      };
      const service = new AttendanceService(prisma as never);
      await expect(service.deskScan(token, "desk-token-that-is-long-enough")).resolves.toMatchObject({ code: "checked_in" });
      expect(prisma.attendance.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ memberId: "member-1", method: "qr", scannedById: null, kioskDeviceId: "desk-1" }),
      }));

      prisma.attendance.create.mockClear();
      await service.record("admin-1", "member-1", "manual", new Date("2026-12-03T01:00:00.000Z"));
      expect(prisma.attendance.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ scannedById: "admin-1", kioskDeviceId: null }),
      }));
    } finally {
      if (previous === undefined) delete process.env.ATTENDANCE_QR_SECRET;
      else process.env.ATTENDANCE_QR_SECRET = previous;
    }
  });
});

describe("member check-in access", () => {
  const member = { id: "member-9", email: "member@gym.test", role: "member" as const, fullName: "Ana" };

  it("recognizes monthly and 3-month plans, and refuses a day pass", () => {
    expect(planAllowsMemberScan({ name: "Monthly", durationDays: 30 })).toBe(true);
    expect(planAllowsMemberScan({ name: "30 days", durationDays: 30 })).toBe(true);
    expect(planAllowsMemberScan({ name: "3months", durationDays: 90 })).toBe(true);
    expect(planAllowsMemberScan({ name: "3 months", durationDays: 10 })).toBe(true);
    expect(planAllowsMemberScan({ name: "Quarterly", durationDays: 90 })).toBe(true);
    expect(planAllowsMemberScan({ name: "Walk-IN Fee", durationDays: 1 })).toBe(false);
  });

  it("lets an active monthly member scan without a front-desk device", async () => {
    const previous = process.env.ATTENDANCE_QR_SECRET;
    process.env.ATTENDANCE_QR_SECRET = "test-secret";
    try {
      const { token } = signAttendanceToken("member-1", "test-secret");
      const prisma = {
        membership: {
          findMany: vi.fn().mockResolvedValue([{ plan: { name: "Monthly", durationDays: 30 } }]),
          findFirst: vi.fn().mockResolvedValue(null),
        },
        profile: { findUnique: vi.fn().mockResolvedValue({ id: "member-1", fullName: "Ana", email: "ana@gym.test", role: "member" }) },
        attendance: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ membershipStatus: "No membership", checkedInAt: new Date("2026-12-02T01:00:00.000Z") }),
        },
      };
      const result = await new AttendanceService(prisma as never).memberScan(member, token);
      expect(result.code).toBe("checked_in");
      expect(prisma.attendance.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ memberId: "member-1", method: "qr", scannedById: "member-9", kioskDeviceId: null }),
      }));
    } finally {
      if (previous === undefined) delete process.env.ATTENDANCE_QR_SECRET;
      else process.env.ATTENDANCE_QR_SECRET = previous;
    }
  });

  it("refuses a member without an active monthly or 3-month plan", async () => {
    const prisma = {
      membership: { findMany: vi.fn().mockResolvedValue([{ plan: { name: "Walk-IN Fee", durationDays: 1 } }]) },
      profile: { findUnique: vi.fn() },
    };
    await expect(new AttendanceService(prisma as never).memberScan(member, "a-member-qr-token")).rejects.toThrow(
      "This check-in is for an active monthly or 3-month membership.",
    );
    expect(prisma.profile.findUnique).not.toHaveBeenCalled();
  });
});

describe("attendance days", () => {
  it("splits 11:59 PM and 12:01 AM in Asia/Manila", () => {
    expect(manilaDay(new Date("2026-11-18T15:59:00.000Z")).text).toBe("2026-11-18");
    expect(manilaDay(new Date("2026-11-18T16:01:00.000Z")).text).toBe("2026-11-19");
  });
});

describe("attendance records", () => {
  it("refuses a trainer", async () => {
    const service = new AttendanceService({} as never);
    await expect(service.manual({ ...actor, role: "trainer" }, "member-1")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("does not create a second check-in the same Manila day", async () => {
    const prisma = {
      profile: { findUnique: vi.fn().mockResolvedValue({ id: "member-1", fullName: "Ana Cruz", email: "ana@gym.test", role: "member" }) },
      attendance: {
        findUnique: vi.fn().mockResolvedValue({
          checkedInAt: new Date("2026-11-18T01:00:00.000Z"),
          membershipStatus: "No membership",
        }),
        create: vi.fn(),
      },
    };
    const service = new AttendanceService(prisma as never);
    const result = await service.record(actor.id, "member-1", "qr", new Date("2026-11-18T02:00:00.000Z"));
    expect(result.code).toBe("already_checked_in");
    expect(result.message).toBe("Already checked in today at 09:00");
    expect(prisma.attendance.create).not.toHaveBeenCalled();
  });

  it("prefixes formula-like names in the CSV export", async () => {
    const prisma = {
      attendance: {
        findMany: vi.fn().mockResolvedValue([{
          checkedInAt: new Date("2026-11-18T01:00:00.000Z"),
          member: { fullName: "=cmd", email: "ana@gym.test" },
          membershipStatus: "No membership",
        }]),
      },
    };
    const service = new AttendanceService(prisma as never);
    const file = await service.file(actor, { preset: "30d" }, "csv");
    expect(file.filename).toMatch(/^fitness-infinity-attendance-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(file.body.toString("utf8")).toContain(`"'=cmd"`);
    expect(file.body.toString("utf8").startsWith("\uFEFF")).toBe(true);
  });
});
