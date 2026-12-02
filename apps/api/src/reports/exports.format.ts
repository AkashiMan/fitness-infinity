import { formatDays, manilaDateParts } from "../format/days";
import { toCsv } from "./format";
import { manilaStamp } from "./range";

export const APPOINTMENT_WORDS: Record<string, string> = {
  awaiting_payment: "Awaiting payment",
  verifying: "Verifying",
  paid: "Paid",
  approved: "Approved",
  completed: "Completed",
  no_show: "No-show",
  cancelled: "Cancelled",
  expired: "Expired",
};

export function exportFileName(kind: string, generatedAt: Date, ext: "csv" | "xlsx") {
  return `fitness-infinity-${kind}-${manilaStamp(generatedAt).date}.${ext}`;
}

export function membershipExportStatus(
  row: { status: string; endsAt: Date },
  now: Date,
) {
  if (row.status === "pending") return "Pending";
  if (row.status === "cancelled") return "Cancelled";
  if (row.status === "rejected") return "Rejected";
  if (row.status === "expired") return "Expired";
  const end = manilaDateParts(row.endsAt);
  const today = manilaDateParts(now);
  if (Date.UTC(end.y, end.m, end.d) < Date.UTC(today.y, today.m, today.d)) return "Expired";
  return "Active";
}

export function attendanceMethod(method: string) {
  return method === "qr" ? "QR Code" : "Manual";
}

export type MemberExport = {
  id: string;
  name: string;
  email: string;
  plan: string;
  startsAt: Date | null;
  endsAt: Date | null;
  status: string;
  registeredAt: Date;
};

export type TrainerExport = {
  id: string;
  name: string;
  email: string;
  specialty: string;
  phone: string;
  status: string;
};

export type AppointmentExport = {
  id: string;
  memberName: string;
  trainerName: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
};

export type AttendanceExport = {
  id: string;
  memberId: string;
  memberName: string;
  checkedInAt: Date;
  method: string;
  membershipStatus: string;
};

export type PlanExport = {
  id: string;
  name: string;
  pricePhp: number;
  durationDays: number;
  active: boolean;
};

function day(date: Date | null) {
  return date ? manilaStamp(date).date : "";
}

export function membersCsv(rows: MemberExport[]) {
  return toCsv([
    ["Member ID", "Full Name", "Email", "Membership Plan", "Start", "Expiration", "Status", "Registration Date"],
    ...rows.map((row) => [row.id, row.name, row.email, row.plan, day(row.startsAt), day(row.endsAt), row.status, day(row.registeredAt)]),
  ]);
}

export function trainersCsv(rows: TrainerExport[]) {
  return toCsv([
    ["Trainer ID", "Full Name", "Email", "Specialty", "Contact Number", "Account Status"],
    ...rows.map((row) => [row.id, row.name, row.email, row.specialty, row.phone, row.status]),
  ]);
}

export function appointmentsCsv(rows: AppointmentExport[]) {
  return toCsv([
    ["Booking ID", "Member Name", "Trainer Name", "Appointment Date", "Start Time", "End Time", "Status"],
    ...rows.map((row) => [
      row.id,
      row.memberName,
      row.trainerName,
      manilaStamp(row.startsAt).date,
      manilaStamp(row.startsAt).time,
      manilaStamp(row.endsAt).time,
      APPOINTMENT_WORDS[row.status] || row.status,
    ]),
  ]);
}

export function attendanceCsv(rows: AttendanceExport[]) {
  return toCsv([
    ["Attendance ID", "Member ID", "Member Name", "Check-in Date", "Check-in Time", "Attendance Method", "Membership at check-in"],
    ...rows.map((row) => [
      row.id,
      row.memberId,
      row.memberName,
      manilaStamp(row.checkedInAt).date,
      manilaStamp(row.checkedInAt).time,
      attendanceMethod(row.method),
      row.membershipStatus,
    ]),
  ]);
}

export function plansCsv(rows: PlanExport[]) {
  return toCsv([
    ["Plan ID", "Plan Name", "Price", "Duration", "Status"],
    ...rows.map((row) => [row.id, row.name, row.pricePhp, formatDays(row.durationDays), row.active ? "Active" : "Inactive"]),
  ]);
}
