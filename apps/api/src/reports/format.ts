export type MoneyRow = {
  at: Date;
  memberName: string;
  amountPhp: number;
};

export type MembershipRow = MoneyRow & {
  plan: string;
  source: string;
};

export type SessionRow = MoneyRow & {
  trainerName: string;
};

export type RefundRow = MoneyRow & {
  status: string;
};

export type AppointmentRow = {
  at: Date;
  memberName: string;
  trainerName: string;
  status: string;
  purpose: string;
};

export type NewMemberRow = {
  at: Date;
  name: string;
  email: string;
};

export type PlanRow = {
  plan: string;
  count: number;
  amountPhp: number;
};

export type TrainerSessionRow = {
  trainerName: string;
  count: number;
};

export type ReportHeadline = {
  verifiedPayments: number;
  revenuePhp: number;
  refundsQueuedPhp: number;
  refundsSentPhp: number;
  refundTotalPhp: number;
};

export type ReportData = {
  title: string;
  filterLabel: string;
  statusLabel: string;
  trainerLabel: string;
  planLabel: string;
  generatedAt: Date;
  headline: ReportHeadline;
  memberships: MembershipRow[];
  sessions: SessionRow[];
  refunds: RefundRow[];
  appointments: AppointmentRow[];
  newMembers: NewMemberRow[];
  topPlans: PlanRow[];
  trainerSessions: TrainerSessionRow[];
};

export function reportHeadline(input: {
  sessionPhp: number;
  sessionCount: number;
  mayaPhp: number;
  mayaCount: number;
  staffPhp: number;
  staffCount: number;
  refundsQueuedPhp: number;
  refundsSentPhp: number;
}): ReportHeadline {
  const refundsQueuedPhp = roundMoney(input.refundsQueuedPhp);
  const refundsSentPhp = roundMoney(input.refundsSentPhp);
  return {
    verifiedPayments: input.sessionCount + input.mayaCount + input.staffCount,
    revenuePhp: roundMoney(input.sessionPhp + input.mayaPhp + input.staffPhp - input.refundsSentPhp),
    refundsQueuedPhp,
    refundsSentPhp,
    refundTotalPhp: roundMoney(refundsQueuedPhp + refundsSentPhp),
  };
}

export function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

export function statusWords(status: string) {
  return status.replaceAll("_", " ");
}

export function exportRowCount(data: Pick<ReportData, "memberships" | "sessions" | "refunds" | "appointments" | "newMembers" | "topPlans" | "trainerSessions">) {
  return data.memberships.length
    + data.sessions.length
    + data.refunds.length
    + data.appointments.length
    + data.newMembers.length
    + data.topPlans.length
    + data.trainerSessions.length;
}

const FORMULA = /^[=+\-@\t]/;

export function safeText(value: string) {
  if (FORMULA.test(value)) return `'${value}`;
  return value;
}

export function csvCell(value: string | number | null | undefined) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return '""';
    return String(value);
  }
  const text = safeText(value == null ? "" : String(value));
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(rows: (string | number | null | undefined)[][]) {
  const body = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return `\uFEFF${body}\r\n`;
}

function iso(date: Date) {
  return date.toISOString();
}

export function reportCsv(data: ReportData) {
  const rows: (string | number | null)[][] = [
    ["Summary"],
    ["Title", data.title],
    ["Filter", data.filterLabel],
    ["Status", data.statusLabel],
    ["Trainer", data.trainerLabel],
    ["Plan", data.planLabel],
    ["Generated", data.generatedAt.toISOString()],
    ["Verified payments", data.headline.verifiedPayments],
    ["Revenue", data.headline.revenuePhp],
    ["Refunds queued", data.headline.refundsQueuedPhp],
    ["Refunds sent", data.headline.refundsSentPhp],
    [],
    ["Membership revenue"],
    ["Date", "Member", "Plan", "Amount", "Source"],
    ...data.memberships.map((row) => [iso(row.at), row.memberName, row.plan, row.amountPhp, row.source]),
    ["", "", "Total", roundMoney(data.memberships.reduce((sum, row) => sum + row.amountPhp, 0)), ""],
    [],
    ["Session revenue"],
    ["Date", "Member", "Trainer", "Amount"],
    ...data.sessions.map((row) => [iso(row.at), row.memberName, row.trainerName, row.amountPhp]),
    ["", "", "Total", roundMoney(data.sessions.reduce((sum, row) => sum + row.amountPhp, 0))],
    [],
    ["Refunds"],
    ["Date", "Member", "Amount", "Status"],
    ...data.refunds.map((row) => [iso(row.at), row.memberName, row.amountPhp, statusWords(row.status)]),
    ["", "Total", roundMoney(data.refunds.reduce((sum, row) => sum + row.amountPhp, 0)), ""],
    [],
    ["Appointments"],
    ["Date", "Member", "Trainer", "Status", "Purpose"],
    ...data.appointments.map((row) => [iso(row.at), row.memberName, row.trainerName, statusWords(row.status), row.purpose]),
    [],
    ["New members"],
    ["Date", "Name", "Email"],
    ...data.newMembers.map((row) => [iso(row.at), row.name, row.email]),
    [],
    ["Top plans"],
    ["Plan", "Count", "Amount"],
    ...data.topPlans.map((row) => [row.plan, row.count, row.amountPhp]),
    [],
    ["Trainer sessions"],
    ["Trainer", "Sessions"],
    ...data.trainerSessions.map((row) => [row.trainerName, row.count]),
  ];
  return toCsv(rows);
}
