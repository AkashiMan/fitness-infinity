import { BadRequestException } from "@nestjs/common";

const MANILA_MS = 8 * 60 * 60 * 1000;

export const REPORT_PRESETS = ["today", "7d", "30d", "month", "last_month", "custom"] as const;
export type ReportPreset = (typeof REPORT_PRESETS)[number];

export type ReportWindow = {
  preset: ReportPreset;
  label: string;
  from: Date;
  to: Date;
};

function manilaParts(date: Date) {
  const shifted = new Date(date.getTime() + MANILA_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
  };
}

export function manilaStart(y: number, monthIndex: number, day: number) {
  return new Date(Date.UTC(y, monthIndex, day, 0, 0) - MANILA_MS);
}

function parseDay(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const instant = manilaStart(y, m - 1, d);
  const back = manilaParts(instant);
  if (back.y !== y || back.m !== m - 1 || back.d !== d) return null;
  return instant;
}

export function reportWindow(
  preset: ReportPreset = "30d",
  now = new Date(),
  custom?: { from?: string; to?: string },
): ReportWindow {
  const { y, m, d } = manilaParts(now);
  const endOfToday = manilaStart(y, m, d + 1);
  if (preset === "today") {
    return { preset, label: "Today", from: manilaStart(y, m, d), to: endOfToday };
  }
  if (preset === "7d") {
    return { preset, label: "Last 7 days", from: manilaStart(y, m, d - 6), to: endOfToday };
  }
  if (preset === "30d") {
    return { preset, label: "Last 30 days", from: manilaStart(y, m, d - 29), to: endOfToday };
  }
  if (preset === "month") {
    return { preset, label: "This month", from: manilaStart(y, m, 1), to: endOfToday };
  }
  if (preset === "last_month") {
    return { preset, label: "Last month", from: manilaStart(y, m - 1, 1), to: manilaStart(y, m, 1) };
  }
  const from = custom?.from ? parseDay(custom.from) : null;
  const to = custom?.to ? parseDay(custom.to) : null;
  if (!from || !to) throw new BadRequestException("Choose a start and end date.");
  if (from.getTime() > to.getTime()) {
    throw new BadRequestException("The start date has to be on or before the end date.");
  }
  const end = manilaParts(to);
  return {
    preset: "custom",
    label: `${custom?.from} to ${custom?.to}`,
    from,
    to: manilaStart(end.y, end.m, end.d + 1),
  };
}

export function manilaDay(date: Date) {
  const { y, m, d } = manilaParts(date);
  const text = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return { text, value: new Date(`${text}T00:00:00.000Z`) };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function manilaLong(date: Date) {
  const { y, m, d } = manilaParts(date);
  return `${MONTHS[m]} ${d}, ${y}`;
}

export function manilaStamp(date: Date) {
  const shifted = new Date(date.getTime() + MANILA_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  const hour = String(shifted.getUTCHours()).padStart(2, "0");
  const minute = String(shifted.getUTCMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${d}`, time: `${hour}:${minute}` };
}

export function reportFileName(generatedAt: Date, ext: "xlsx" | "csv") {
  return `fitness-infinity-report-${manilaStamp(generatedAt).date}.${ext}`;
}

/** A Date whose local calendar fields are the Asia/Manila wall clock. */
export function manilaExcelDate(date: Date) {
  const shifted = new Date(date.getTime() + MANILA_MS);
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    shifted.getUTCHours(),
    shifted.getUTCMinutes(),
    0,
    0,
  );
}
