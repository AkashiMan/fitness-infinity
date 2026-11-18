import { ForbiddenException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { manilaDay } from "../reports/range";
import { AttendanceService } from "./attendance.service";
import { readAttendanceToken, signAttendanceToken } from "./token";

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

  it("rejects a tampered token", () => {
    const { token } = signAttendanceToken("member-1", secret, now);
    const flipped = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    expect(readAttendanceToken(flipped, secret, now).ok).toBe(false);
    expect(readAttendanceToken(token, "other-secret", now)).toEqual({ ok: false, code: "invalid" });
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
    await expect(service.record({ ...actor, role: "trainer" }, "member-1", "qr")).rejects.toBeInstanceOf(ForbiddenException);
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
    const result = await service.record(actor, "member-1", "qr", new Date("2026-11-18T02:00:00.000Z"));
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
