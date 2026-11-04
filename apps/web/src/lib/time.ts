import { formatInTimeZone, toZonedTime } from "date-fns-tz";

export const TZ = "Asia/Manila";

export const fmt = (iso: string | Date, pattern = "MMM d, yyyy h:mm a") =>
  formatInTimeZone(new Date(iso), TZ, pattern);

export const ymd = (d: Date) => formatInTimeZone(d, TZ, "yyyy-MM-dd");

export function startOfDay(d: Date) {
  const z = toZonedTime(d, TZ);
  z.setHours(0, 0, 0, 0);
  return z;
}
