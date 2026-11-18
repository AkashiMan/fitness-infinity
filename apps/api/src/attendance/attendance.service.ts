import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AttendanceMethod, Prisma } from "@prisma/client";
import { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma";
import { manilaDay, manilaLong, manilaStamp, manilaStart, reportWindow, type ReportPreset } from "../reports/range";
import { safeText, toCsv } from "../reports/format";
import { attendanceWorkbook } from "../reports/excel";
import { allowAttendanceToken, readAttendanceToken, signAttendanceToken } from "./token";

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
    const read = readAttendanceToken(token, secret());
    if (!read.ok) {
      throw new BadRequestException({
        code: read.code,
        message: read.code === "expired" ? "QR expired, ask the member to refresh" : "Invalid QR",
      });
    }
    return this.record(actor, read.memberId, "qr");
  }

  async manual(actor: AuthUser, memberId: string) {
    staff(actor);
    return this.record(actor, memberId, "manual");
  }

  async record(actor: AuthUser, memberId: string, method: AttendanceMethod, now = new Date()) {
    staff(actor);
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
          scannedById: actor.id,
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
                { fullName: { contains: needle, mode: "insensitive" } },
                { email: { contains: needle, mode: "insensitive" } },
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
