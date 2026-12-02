import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma";
import { manilaStart } from "./range";
import {
  attendanceCsv,
  appointmentsCsv,
  exportFileName,
  membersCsv,
  membershipExportStatus,
  plansCsv,
  trainersCsv,
  type AppointmentExport,
  type AttendanceExport,
  type MemberExport,
  type PlanExport,
  type TrainerExport,
} from "./exports.format";
import { membersWorkbook } from "./excel";

function dayStart(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new BadRequestException("Use a YYYY-MM-DD date");
  return manilaStart(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function exportBounds(from?: string, to?: string) {
  if (!from && !to) return null;
  const start = from ? dayStart(from) : new Date(0);
  const end = to ? new Date(dayStart(to).getTime() + 24 * 60 * 60 * 1000) : new Date("2999-01-01T00:00:00.000Z");
  if (end <= start) throw new BadRequestException("The end date is before the start date");
  return { gte: start, lt: end };
}

@Injectable()
export class ExportsService {
  constructor(private readonly prisma: PrismaService) {}

  async members(from?: string, to?: string, now = new Date()): Promise<MemberExport[]> {
    const createdAt = exportBounds(from, to);
    const rows = await this.prisma.profile.findMany({
      where: { role: "member", ...(createdAt ? { createdAt } : {}) },
      include: { memberships: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } } },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => {
      const membership = row.memberships[0];
      return {
        id: row.id,
        name: row.fullName || "",
        email: row.email,
        plan: membership?.plan.name || "",
        startsAt: membership?.startsAt || null,
        endsAt: membership?.endsAt || null,
        status: membership ? membershipExportStatus(membership, now) : "",
        registeredAt: row.createdAt,
      };
    });
  }

  async trainers(): Promise<TrainerExport[]> {
    const rows = await this.prisma.trainer.findMany({
      include: { profile: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.profile.fullName || "",
      email: row.profile.email,
      specialty: row.specialization,
      phone: row.profile.phone || "",
      status: row.isActive && row.profile.isActive !== false ? "Active" : "Inactive",
    }));
  }

  async appointments(from?: string, to?: string): Promise<AppointmentExport[]> {
    const startsAt = exportBounds(from, to);
    const rows = await this.prisma.appointment.findMany({
      where: startsAt ? { startsAt } : undefined,
      include: { member: true, trainer: { include: { profile: true } } },
      orderBy: { startsAt: "asc" },
    });
    return rows.map((row) => ({
      id: row.id,
      memberName: row.member.fullName || row.member.email,
      trainerName: row.trainer.profile.fullName || row.trainer.profile.email,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      status: row.status,
    }));
  }

  async attendance(from?: string, to?: string): Promise<AttendanceExport[]> {
    const checkedInAt = exportBounds(from, to);
    const rows = await this.prisma.attendance.findMany({
      where: checkedInAt ? { checkedInAt } : undefined,
      include: { member: true },
      orderBy: { checkedInAt: "asc" },
    });
    return rows.map((row) => ({
      id: row.id,
      memberId: row.memberId,
      memberName: row.member.fullName || row.member.email,
      checkedInAt: row.checkedInAt,
      method: row.method,
      membershipStatus: row.membershipStatus,
    }));
  }

  async plans(): Promise<PlanExport[]> {
    const rows = await this.prisma.membershipPlan.findMany({ orderBy: { durationDays: "asc" } });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      pricePhp: Number(row.pricePhp),
      durationDays: row.durationDays,
      active: row.isActive,
    }));
  }

  async file(kind: "members" | "trainers" | "appointments" | "attendance" | "plans", ext: "csv" | "xlsx", from?: string, to?: string) {
    const generatedAt = new Date();
    if (kind === "members") {
      const rows = await this.members(from, to, generatedAt);
      const body = ext === "xlsx" ? await membersWorkbook(rows) : Buffer.from(membersCsv(rows), "utf8");
      return { filename: exportFileName("members", generatedAt, ext), rows: rows.length, body };
    }
    if (ext === "xlsx") throw new BadRequestException("Excel is available for members");
    if (kind === "trainers") {
      const rows = await this.trainers();
      return { filename: exportFileName("trainers", generatedAt, "csv"), rows: rows.length, body: Buffer.from(trainersCsv(rows), "utf8") };
    }
    if (kind === "appointments") {
      const rows = await this.appointments(from, to);
      return { filename: exportFileName("appointments", generatedAt, "csv"), rows: rows.length, body: Buffer.from(appointmentsCsv(rows), "utf8") };
    }
    if (kind === "attendance") {
      const rows = await this.attendance(from, to);
      return { filename: exportFileName("attendance", generatedAt, "csv"), rows: rows.length, body: Buffer.from(attendanceCsv(rows), "utf8") };
    }
    const rows = await this.plans();
    return { filename: exportFileName("plans", generatedAt, "csv"), rows: rows.length, body: Buffer.from(plansCsv(rows), "utf8") };
  }
}
