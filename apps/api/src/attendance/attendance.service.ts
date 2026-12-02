import { createHash, randomBytes } from "crypto";
import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from "@nestjs/common";
import { AttendanceMethod, Prisma } from "@prisma/client";
import { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma";
import { manilaDay, manilaLong, manilaStamp, manilaStart, reportWindow, type ReportPreset } from "../reports/range";
import { safeText, toCsv } from "../reports/format";
import { attendanceWorkbook } from "../reports/excel";
import { allowAttendanceToken, consumeAttendanceToken, readAttendanceToken, signAttendanceToken } from "./token";

const PAGE_MAX = 100;

type MembershipRow = { id: string; status: string; endsAt: Date } | null;

export function membershipSnapshot(row: MembershipRow, now: Date) {
  if (!row) return { membershipId: null as string | null, membershipStatus: "No membership" };
  if (row.status === "pending") return { membershipId: row.id, membershipStatus: "Pending" };
  if (row.status === "active" && row.endsAt.getTime() >= now.getTime()) {
    return { membershipId: row.id, membershipStatus: `Active until ${manilaLong(row.endsAt)}` };
  }
  return { membershipId: row.id, membershipStatus: "Expired" };
}

function staff(actor: AuthUser) {
  if (actor.role !== "admin" && actor.role !== "super_admin") {
    throw new ForbiddenException("You cannot access this workspace");
  }
}

function deskHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

const REVOKED_DEVICE = "This device is no longer authorized. Please contact the administrator.";
const MEMBER_SCAN_REFUSAL = "This check-in is for an active monthly or 3-month membership.";

export function planAllowsMemberScan(plan: { name: string; durationDays: number }) {
  const name = plan.name.trim().toLowerCase().replace(/\s+/g, " ");
  const days = plan.durationDays;
  const monthly = (days >= 28 && days <= 31) || name === "monthly";
  const quarter = (days >= 89 && days <= 92) || name === "3 months" || name === "3 month" || name === "3months" || name === "quarterly";
  return monthly || quarter;
}

function databaseErrorText(error: unknown) {
  const messages: string[] = [];
  let code: string | null = null;
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    const record = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (!code && typeof record.code === "string" && record.code) code = record.code;
    if (typeof record.message === "string" && record.message.trim()) {
      messages.push(record.message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgresql://redacted").trim());
    }
    current = record.cause;
  }
  const message = [...messages].reverse().find((item) => !item.startsWith("Invalid `prisma")) || messages[0] || "The attendance database request failed.";
  return { code, message };
}

function throwDatabaseError(error: unknown, action: string): never {
  const detail = databaseErrorText(error);
  console.error(`[attendance] ${action} failed`, detail.code, detail.message);
  const connection = detail.code === "P1001" || detail.code === "P1002" || detail.code === "P1017"
    || /timeout exceeded when trying to connect|ECONN|ETIMEDOUT|EACCES|ENOTFOUND|bridge refused|bridge is not connected/i.test(detail.message);
  throw new HttpException(detail.message, connection ? HttpStatus.SERVICE_UNAVAILABLE : HttpStatus.INTERNAL_SERVER_ERROR);
}

function secret() {
  const value = process.env.ATTENDANCE_QR_SECRET || "";
  if (!value || value === "replace-with-a-long-random-string") {
    throw new BadRequestException("Attendance QR is not configured");
  }
  return value;
}

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService) {}

  token(actor: AuthUser) {
    if (actor.role !== "member") throw new ForbiddenException("You cannot access this workspace");
    if (!allowAttendanceToken(actor.id)) {
      throw new BadRequestException("Wait a moment, then refresh the QR.");
    }
    return signAttendanceToken(actor.id, secret());
  }

  async history(actor: AuthUser, page = 1) {
    if (actor.role !== "member") throw new ForbiddenException("You cannot access this workspace");
    const take = 20;
    const skip = Math.max(0, page - 1) * take;
    const [rows, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where: { memberId: actor.id },
        orderBy: { checkedInAt: "desc" },
        skip,
        take,
        select: { id: true, checkedInAt: true, method: true, membershipStatus: true },
      }),
      this.prisma.attendance.count({ where: { memberId: actor.id } }),
    ]);
    return { rows, total, page, pageSize: take };
  }

  async scan(actor: AuthUser, token: string) {
    staff(actor);
    return this.scanToken(token, actor.id);
  }

  async memberScanAccess(actor: AuthUser) {
    if (actor.role !== "member") throw new ForbiddenException("You cannot access this workspace");
    return { allowed: await this.memberScanAllowed(actor.id) };
  }

  async memberScan(actor: AuthUser, token: string) {
    if (actor.role !== "member") throw new ForbiddenException("You cannot access this workspace");
    if (!await this.memberScanAllowed(actor.id)) throw new ForbiddenException(MEMBER_SCAN_REFUSAL);
    return this.scanToken(token, actor.id);
  }

  private async memberScanAllowed(memberId: string, now = new Date()) {
    const rows = await this.prisma.membership.findMany({
      where: {
        memberId,
        status: "active",
        startsAt: { lte: now },
        endsAt: { gte: now },
      },
      select: { plan: { select: { name: true, durationDays: true } } },
    });
    return rows.some((row) => planAllowsMemberScan(row.plan));
  }

  async deskScan(token: string, deskToken: string) {
    const deviceId = await this.assertDesk(deskToken);
    return this.scanToken(token, null, true, deviceId);
  }

  async createDeskDevice(actor: AuthUser, label?: string) {
    staff(actor);
    const token = randomBytes(32).toString("base64url");
    const row = await this.prisma.frontDeskDevice.create({
      data: {
        tokenHash: deskHash(token),
        label: (label || "Front desk").trim().slice(0, 80) || "Front desk",
        createdById: actor.id,
      },
    });
    return { id: row.id, label: row.label, token };
  }

  async listDeskDevices(actor: AuthUser) {
    staff(actor);
    const rows = await this.prisma.frontDeskDevice.findMany({ orderBy: { createdAt: "desc" }, take: 20 });
    return rows.map((row) => ({
      id: row.id,
      label: row.label,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt?.toISOString() || null,
      revokedAt: row.revokedAt?.toISOString() || null,
    }));
  }

  async revokeDeskDevice(actor: AuthUser, id: string) {
    staff(actor);
    try {
      const row = await this.prisma.frontDeskDevice.findUnique({ where: { id } });
      if (!row) throw new NotFoundException("That front-desk device was not found.");
      if (!row.revokedAt) {
        await this.prisma.frontDeskDevice.update({ where: { id }, data: { revokedAt: new Date() } });
      }
      const saved = await this.prisma.frontDeskDevice.findUnique({ where: { id }, select: { revokedAt: true } });
      if (!saved?.revokedAt) throw new Error("Revoke did not save revoked_at.");
      return { id, revoked: true, revokedAt: saved.revokedAt.toISOString() };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throwDatabaseError(error, "revoke");
    }
  }

  private async assertDesk(deskToken: string) {
    const token = deskToken.trim();
    if (token.length < 20) throw new ForbiddenException("This device is not authorized for check-in.");
    let row: { id: string; revokedAt: Date | null } | null;
    try {
      row = await this.prisma.frontDeskDevice.findUnique({ where: { tokenHash: deskHash(token) } });
    } catch (error) {
      throwDatabaseError(error, "desk-check");
    }
    if (!row) throw new ForbiddenException("This device is not authorized for check-in.");
    if (row.revokedAt) throw new ForbiddenException(REVOKED_DEVICE);
    try {
      await this.prisma.frontDeskDevice.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } });
    } catch (error) {
      throwDatabaseError(error, "desk-use");
    }
    return row.id;
  }

  async manual(actor: AuthUser, memberId: string) {
    staff(actor);
    return this.record(actor.id, memberId, "manual");
  }

  private async scanToken(token: string, scannerId: string | null, singleUse = false, kioskDeviceId: string | null = null) {
    const read = singleUse ? consumeAttendanceToken(token, secret()) : readAttendanceToken(token, secret());
    if (!read.ok) {
      const message = read.code === "expired"
        ? "QR expired, ask the member to refresh"
        : read.code === "reused"
          ? "This QR was already used. Ask the member to refresh."
          : "Invalid QR";
      throw new BadRequestException({ code: read.code, message });
    }
    return this.record(scannerId, read.memberId, "qr", new Date(), kioskDeviceId);
  }

  async record(scannerId: string | null, memberId: string, method: AttendanceMethod, now = new Date(), kioskDeviceId: string | null = null) {
    const member = await this.prisma.profile.findUnique({
      where: { id: memberId },
      select: { id: true, fullName: true, email: true, role: true },
    });
    if (!member || member.role !== "member") throw new NotFoundException("That member was not found.");
    const day = manilaDay(now);
    const existing = await this.prisma.attendance.findUnique({
      where: { memberId_localDate: { memberId, localDate: day.value } },
    });
    if (existing) return this.already(member, existing.checkedInAt, existing.membershipStatus);
    const membership = await this.prisma.membership.findFirst({
      where: { memberId },
      orderBy: { endsAt: "desc" },
      select: { id: true, status: true, endsAt: true },
    });
    const snap = membershipSnapshot(membership, now);
    try {
      const row = await this.prisma.attendance.create({
        data: {
          memberId,
          localDate: day.value,
          method,
          scannedById: scannerId,
          kioskDeviceId,
          membershipId: snap.membershipId,
          membershipStatus: snap.membershipStatus,
          checkedInAt: now,
        },
      });
      return {
        code: "checked_in" as const,
        message: "Checked in",
        name: member.fullName?.trim() || member.email,
        email: member.email,
        membershipStatus: row.membershipStatus,
        checkedInAt: row.checkedInAt.toISOString(),
        time: manilaStamp(row.checkedInAt).time,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const again = await this.prisma.attendance.findUnique({
          where: { memberId_localDate: { memberId, localDate: day.value } },
        });
        if (again) return this.already(member, again.checkedInAt, again.membershipStatus);
      }
      throw error;
    }
  }

  private already(member: { fullName: string | null; email: string }, at: Date, membershipStatus: string) {
    const time = manilaStamp(at).time;
    return {
      code: "already_checked_in" as const,
      message: `Already checked in today at ${time}`,
      name: member.fullName?.trim() || member.email,
      email: member.email,
      membershipStatus,
      checkedInAt: at.toISOString(),
      time,
    };
  }

  async list(actor: AuthUser, query: AttendanceQuery) {
    staff(actor);
    const where = this.where(query);
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(PAGE_MAX, Math.max(1, query.pageSize || 50));
    const [rows, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        orderBy: { checkedInAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { member: { select: { fullName: true, email: true } } },
      }),
      this.prisma.attendance.count({ where }),
    ]);
    return {
      rows: rows.map(serialize),
      total,
      page,
      pageSize,
    };
  }

  async calendar(actor: AuthUser, month: string) {
    staff(actor);
    const match = /^(\d{4})-(\d{2})$/.exec(month);
    if (!match) throw new BadRequestException("Choose a month.");
    const y = Number(match[1]);
    const m = Number(match[2]);
    if (m < 1 || m > 12) throw new BadRequestException("Choose a month.");
    const from = manilaDay(manilaStart(y, m - 1, 1)).value;
    const to = manilaDay(manilaStart(y, m, 1)).value;
    const rows = await this.prisma.attendance.groupBy({
      by: ["localDate"],
      where: { localDate: { gte: from, lt: to } },
      _count: { _all: true },
    });
    return {
      month,
      days: rows.map((row) => ({
        date: row.localDate.toISOString().slice(0, 10),
        count: row._count._all,
      })),
    };
  }

  async file(actor: AuthUser, query: AttendanceQuery, ext: "csv" | "xlsx") {
    staff(actor);
    const where = this.where(query);
    const rows = await this.prisma.attendance.findMany({
      where,
      orderBy: { checkedInAt: "asc" },
      take: 5000,
      include: { member: { select: { fullName: true, email: true } } },
    });
    const window = this.window(query);
    const generatedAt = new Date();
    const data = rows.map((row) => ({
      at: row.checkedInAt,
      name: row.member.fullName?.trim() || row.member.email,
      email: row.member.email,
      status: row.membershipStatus,
    }));
    const filename = `fitness-infinity-attendance-${manilaStamp(generatedAt).date}.${ext}`;
    if (ext === "csv") {
      const body = toCsv([
        ["Summary"],
        ["Title", "Attendance"],
        ["Filter", window.label],
        ["Generated", generatedAt.toISOString()],
        ["Check-ins", data.length],
        [],
        ["Date", "Time", "Member", "Email", "Membership status"],
        ...data.map((row) => [manilaStamp(row.at).date, manilaStamp(row.at).time, safeText(row.name), safeText(row.email), safeText(row.status)]),
      ]);
      return { filename, rows: data.length, body: Buffer.from(body, "utf8") };
    }
    const body = await attendanceWorkbook({ title: "Attendance", filterLabel: window.label, generatedAt, rows: data });
    return { filename, rows: data.length, body };
  }

  async remove(actor: AuthUser, id: string, reason: string) {
    if (actor.role !== "super_admin") throw new ForbiddenException("You cannot access this workspace");
    const note = reason.trim();
    if (note.length < 3) throw new BadRequestException("Say why this check-in is being removed.");
    const row = await this.prisma.attendance.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("That check-in was not found.");
    await this.prisma.$transaction([
      this.prisma.attendanceDeletion.create({
        data: { attendanceId: row.id, deletedById: actor.id, reason: note },
      }),
      this.prisma.attendance.delete({ where: { id } }),
    ]);
    return { ok: true };
  }

  private window(query: AttendanceQuery) {
    return reportWindow((query.preset || "30d") as ReportPreset, new Date(), { from: query.from, to: query.to });
  }

  private where(query: AttendanceQuery): Prisma.AttendanceWhereInput {
    const window = this.window(query);
    const from = manilaDay(window.from).value;
    const to = manilaDay(window.to).value;
    const needle = query.q?.trim();
    return {
      localDate: { gte: from, lt: to },
      ...(query.method ? { method: query.method } : {}),
      ...(needle
        ? {
            member: {
              OR: [
                { fullName: { contains: needle } },
                { email: { contains: needle } },
              ],
            },
          }
        : {}),
    };
  }
}

function serialize(row: {
  id: string;
  checkedInAt: Date;
  localDate: Date;
  method: AttendanceMethod;
  membershipStatus: string;
  member: { fullName: string | null; email: string };
}) {
  return {
    id: row.id,
    checkedInAt: row.checkedInAt.toISOString(),
    localDate: row.localDate.toISOString().slice(0, 10),
    method: row.method,
    membershipStatus: row.membershipStatus,
    name: row.member.fullName?.trim() || row.member.email,
    email: row.member.email,
    time: manilaStamp(row.checkedInAt).time,
  };
}

export type AttendanceQuery = {
  preset?: string;
  from?: string;
  to?: string;
  q?: string;
  method?: AttendanceMethod;
  page?: number;
  pageSize?: number;
};
