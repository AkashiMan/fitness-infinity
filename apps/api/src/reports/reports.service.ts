import { Injectable } from "@nestjs/common";
import { AppointmentStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma";
import { reportCsv, reportHeadline, roundMoney, statusWords, exportRowCount, type ReportData } from "./format";
import { reportWorkbook } from "./excel";
import { reportFileName, reportWindow, type ReportPreset } from "./range";

export type ReportFilters = {
  preset?: ReportPreset;
  from?: string;
  to?: string;
  status?: AppointmentStatus;
  trainerId?: string;
  planId?: string;
};

function money(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? roundMoney(amount) : 0;
}

function personName(name: string | null | undefined, fallback: string) {
  return name?.trim() || fallback;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async build(filters: ReportFilters, now = new Date()) {
    const window = reportWindow(filters.preset || "30d", now, { from: filters.from, to: filters.to });
    const range = { gte: window.from, lt: window.to };
    const sessionWhere: Prisma.PaymentWhereInput = {
      status: "verified",
      OR: [
        { verifiedAt: range },
        { verifiedAt: null, createdAt: range },
      ],
      ...(filters.trainerId ? { appointment: { trainerId: filters.trainerId } } : {}),
    };
    const mayaWhere: Prisma.MayaCheckoutWhereInput = {
      purpose: "membership",
      status: "paid",
      applied: true,
      updatedAt: range,
      ...(filters.planId ? { membership: { planId: filters.planId } } : {}),
    };
    const staffWhere: Prisma.MembershipWhereInput = {
      reviewedById: { not: null },
      status: { in: ["active", "expired", "cancelled"] },
      reviewedAt: range,
      ...(filters.planId ? { planId: filters.planId } : {}),
    };
    const appointmentWhere: Prisma.AppointmentWhereInput = {
      startsAt: range,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.trainerId ? { trainerId: filters.trainerId } : {}),
    };

    const [sessions, maya, staff, queued, sent, appointments, newMembers, byStatus, trainers, plans] = await Promise.all([
      this.prisma.payment.findMany({
        where: sessionWhere,
        orderBy: { createdAt: "asc" },
        select: {
          amountPhp: true,
          verifiedAt: true,
          createdAt: true,
          member: { select: { fullName: true } },
          appointment: { select: { trainer: { select: { profile: { select: { fullName: true } } } } } },
        },
      }),
      this.prisma.mayaCheckout.findMany({
        where: mayaWhere,
        orderBy: { updatedAt: "asc" },
        select: {
          amountPhp: true,
          updatedAt: true,
          member: { select: { fullName: true } },
          membership: { select: { plan: { select: { id: true, name: true } } } },
        },
      }),
      this.prisma.membership.findMany({
        where: staffWhere,
        orderBy: { reviewedAt: "asc" },
        select: {
          reviewedAt: true,
          member: { select: { fullName: true } },
          plan: { select: { id: true, name: true, pricePhp: true } },
        },
      }),
      this.prisma.refund.findMany({
        where: { status: "queued", createdAt: range },
        orderBy: { createdAt: "asc" },
        select: {
          amountPhp: true,
          createdAt: true,
          status: true,
          payment: { select: { member: { select: { fullName: true } } } },
          membership: { select: { member: { select: { fullName: true } } } },
        },
      }),
      this.prisma.refund.findMany({
        where: { status: "sent", sentAt: range },
        orderBy: { sentAt: "asc" },
        select: {
          amountPhp: true,
          sentAt: true,
          createdAt: true,
          status: true,
          payment: { select: { member: { select: { fullName: true } } } },
          membership: { select: { member: { select: { fullName: true } } } },
        },
      }),
      this.prisma.appointment.findMany({
        where: appointmentWhere,
        orderBy: { startsAt: "asc" },
        select: {
          startsAt: true,
          status: true,
          purpose: true,
          member: { select: { fullName: true } },
          trainer: { select: { id: true, profile: { select: { fullName: true } } } },
        },
      }),
      this.prisma.profile.findMany({
        where: { role: "member", createdAt: range },
        orderBy: { createdAt: "asc" },
        select: { fullName: true, email: true, createdAt: true },
      }),
      this.prisma.appointment.groupBy({
        by: ["status"],
        where: appointmentWhere,
        _count: true,
      }),
      this.prisma.trainer.findMany({
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
        select: { id: true, profile: { select: { fullName: true } } },
      }),
      this.prisma.membershipPlan.findMany({
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
    ]);

    const sessionRows = sessions.map((row) => ({
      at: row.verifiedAt || row.createdAt,
      memberName: personName(row.member.fullName, "Member"),
      trainerName: personName(row.appointment.trainer.profile.fullName, "Trainer"),
      amountPhp: money(row.amountPhp),
    }));
    const membershipRows = [
      ...maya.map((row) => ({
        at: row.updatedAt,
        memberName: personName(row.member.fullName, "Member"),
        plan: row.membership?.plan.name || "Membership",
        planId: row.membership?.plan.id || "",
        amountPhp: money(row.amountPhp),
        source: "Online payment",
      })),
      ...staff.map((row) => ({
        at: row.reviewedAt || window.from,
        memberName: personName(row.member.fullName, "Member"),
        plan: row.plan.name,
        planId: row.plan.id,
        amountPhp: money(row.plan.pricePhp),
        source: "Entered by staff",
      })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    const refundRows = [
      ...queued.map((row) => ({
        at: row.createdAt,
        memberName: personName(row.payment?.member.fullName || row.membership?.member.fullName, "Member"),
        amountPhp: money(row.amountPhp),
        status: row.status,
      })),
      ...sent.map((row) => ({
        at: row.sentAt || row.createdAt,
        memberName: personName(row.payment?.member.fullName || row.membership?.member.fullName, "Member"),
        amountPhp: money(row.amountPhp),
        status: row.status,
      })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());

    const planTotals = new Map<string, { plan: string; count: number; amountPhp: number }>();
    for (const row of membershipRows) {
      const current = planTotals.get(row.plan) || { plan: row.plan, count: 0, amountPhp: 0 };
      current.count += 1;
      current.amountPhp = roundMoney(current.amountPhp + row.amountPhp);
      planTotals.set(row.plan, current);
    }
    const trainerTotals = new Map<string, { trainerName: string; count: number }>();
    for (const row of appointments) {
      const name = personName(row.trainer.profile.fullName, "Trainer");
      const current = trainerTotals.get(row.trainer.id) || { trainerName: name, count: 0 };
      current.count += 1;
      trainerTotals.set(row.trainer.id, current);
    }

    const sessionPhp = roundMoney(sessionRows.reduce((sum, row) => sum + row.amountPhp, 0));
    const mayaPhp = roundMoney(maya.reduce((sum, row) => sum + money(row.amountPhp), 0));
    const staffPhp = roundMoney(staff.reduce((sum, row) => sum + money(row.plan.pricePhp), 0));
    const queuedPhp = roundMoney(queued.reduce((sum, row) => sum + money(row.amountPhp), 0));
    const sentPhp = roundMoney(sent.reduce((sum, row) => sum + money(row.amountPhp), 0));
    const headline = reportHeadline({
      sessionPhp,
      sessionCount: sessionRows.length,
      mayaPhp,
      mayaCount: maya.length,
      staffPhp,
      staffCount: staff.length,
      refundsQueuedPhp: queuedPhp,
      refundsSentPhp: sentPhp,
    });

    const trainerLabel = filters.trainerId
      ? personName(trainers.find((row) => row.id === filters.trainerId)?.profile.fullName, "Selected trainer")
      : "All trainers";
    const planLabel = filters.planId
      ? plans.find((row) => row.id === filters.planId)?.name || "Selected plan"
      : "All plans";

    const data: ReportData = {
      title: "Fitness Infinity report",
      filterLabel: window.label,
      statusLabel: filters.status ? statusWords(filters.status) : "All statuses",
      trainerLabel,
      planLabel,
      generatedAt: now,
      headline,
      memberships: membershipRows.map(({ planId: _planId, ...row }) => row),
      sessions: sessionRows,
      refunds: refundRows,
      appointments: appointments.map((row) => ({
        at: row.startsAt,
        memberName: personName(row.member.fullName, "Member"),
        trainerName: personName(row.trainer.profile.fullName, "Trainer"),
        status: row.status,
        purpose: row.purpose,
      })),
      newMembers: newMembers.map((row) => ({
        at: row.createdAt,
        name: personName(row.fullName, "Member"),
        email: row.email,
      })),
      topPlans: [...planTotals.values()].sort((a, b) => b.amountPhp - a.amountPhp || b.count - a.count),
      trainerSessions: [...trainerTotals.values()].sort((a, b) => b.count - a.count || a.trainerName.localeCompare(b.trainerName)),
    };

    return {
      window,
      data,
      rows: exportRowCount(data),
      options: {
        trainers: trainers.map((row) => ({ id: row.id, name: personName(row.profile.fullName, "Trainer") })),
        plans: plans.map((row) => ({ id: row.id, name: row.name })),
      },
      appointmentsByStatus: byStatus.map((row) => ({ status: row.status, count: row._count })),
    };
  }

  async view(filters: ReportFilters) {
    const report = await this.build(filters);
    const { headline } = report.data;
    return {
      preset: report.window.preset,
      label: report.window.label,
      from: report.window.from.toISOString(),
      to: report.window.to.toISOString(),
      verifiedPayments: headline.verifiedPayments,
      revenuePhp: headline.revenuePhp,
      refundsQueuedPhp: headline.refundsQueuedPhp,
      refundsSentPhp: headline.refundsSentPhp,
      refundTotalPhp: headline.refundTotalPhp,
      appointments: report.appointmentsByStatus,
      membershipRevenuePhp: roundMoney(report.data.memberships.reduce((sum, row) => sum + row.amountPhp, 0)),
      sessionRevenuePhp: roundMoney(report.data.sessions.reduce((sum, row) => sum + row.amountPhp, 0)),
      memberships: report.data.memberships.map(serializeMoney),
      sessions: report.data.sessions.map(serializeMoney),
      refunds: report.data.refunds.map(serializeMoney),
      newMembers: report.data.newMembers.map((row) => ({ ...row, at: row.at.toISOString() })),
      topPlans: report.data.topPlans,
      trainerSessions: report.data.trainerSessions,
      trainers: report.options.trainers,
      plans: report.options.plans,
      exportRows: report.rows,
    };
  }

  async file(filters: ReportFilters, ext: "xlsx" | "csv") {
    const report = await this.build(filters);
    const filename = reportFileName(report.data.generatedAt, ext);
    const body = ext === "csv" ? Buffer.from(reportCsv(report.data), "utf8") : await reportWorkbook(report.data);
    return { filename, rows: report.rows, body };
  }
}

function serializeMoney<T extends { at: Date }>(row: T) {
  return { ...row, at: row.at.toISOString() };
}
