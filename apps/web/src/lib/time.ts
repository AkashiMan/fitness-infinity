import { formatInTimeZone, toZonedTime } from "date-fns-tz";

export const TZ = "Asia/Manila";

export const fmt = (iso: string | Date, pattern = "MMM d, yyyy h:mm a") =>
  formatInTimeZone(new Date(iso), TZ, pattern);

const WAITING_SESSION = new Set(["awaiting_payment", "verifying", "paid"]);

export function sessionStatusLabel(status: string, startsAt: string | Date, now = new Date()) {
  if (WAITING_SESSION.has(status)) return "Waiting for approval";
  if (status === "approved") return new Date(startsAt).getTime() > now.getTime() ? "Upcoming" : "Confirmed";
  return status;
}

export const ymd = (d: Date) => formatInTimeZone(d, TZ, "yyyy-MM-dd");

export function clockLabel(value: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value.trim());
  if (!match) return value;
  const hour = Number(match[1]);
  if (!Number.isInteger(hour) || hour > 23) return value;
  const suffix = hour >= 12 ? "PM" : "AM";
  const shown = hour % 12 || 12;
  return `${shown}:${match[2]} ${suffix}`;
}

export function clockRange(start: string, end: string) {
  return `${clockLabel(start)} – ${clockLabel(end)}`;
}

export function startOfDay(d: Date) {
  const z = toZonedTime(d, TZ);
  z.setHours(0, 0, 0, 0);
  return z;
}

export function manilaMonthBounds(cursor: Date) {
  const label = formatInTimeZone(cursor, TZ, "MMMM yyyy");
  const y = Number(formatInTimeZone(cursor, TZ, "yyyy"));
  const m = Number(formatInTimeZone(cursor, TZ, "M"));
  const from = new Date(Date.UTC(y, m - 1, 1, 0, 0) - 8 * 60 * 60 * 1000);
  const to = new Date(Date.UTC(y, m, 1, 0, 0) - 8 * 60 * 60 * 1000);
  return { label, y, m, from, to };
}

export function manilaMonthGrid(y: number, m: number) {
  const first = new Date(Date.UTC(y, m - 1, 1, 0, 0) - 8 * 60 * 60 * 1000);
  const js = new Date(first.getTime() + 8 * 60 * 60 * 1000).getUTCDay();
  const weekday = js === 0 ? 7 : js;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: { key: string; day: number | null }[] = [];
  for (let i = 1; i < weekday; i += 1) cells.push({ key: `pad-${i}`, day: null });
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({ key: `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`, day });
  }
  return cells;
}

export function shiftMonth(cursor: Date, delta: number) {
  const y = Number(formatInTimeZone(cursor, TZ, "yyyy"));
  const m = Number(formatInTimeZone(cursor, TZ, "M"));
  return new Date(Date.UTC(y, m - 1 + delta, 15, 4, 0));
}
