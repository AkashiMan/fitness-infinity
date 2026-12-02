const MANILA_MS = 8 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDays(count: number) {
  const n = Math.max(0, Math.trunc(Number.isFinite(count) ? count : 0));
  return `${n} ${n === 1 ? "day" : "days"}`;
}

export function manilaDateParts(date: Date) {
  const shifted = new Date(date.getTime() + MANILA_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
  };
}

export function manilaLongDate(date: Date) {
  const parts = manilaDateParts(date);
  return `${MONTHS[parts.m]} ${parts.d}, ${parts.y}`;
}

export function daysRemaining(endsAt: Date, now = new Date()) {
  const end = manilaDateParts(endsAt);
  const today = manilaDateParts(now);
  const diff = Date.UTC(end.y, end.m, end.d) - Date.UTC(today.y, today.m, today.d);
  return Math.max(0, Math.round(diff / 86400000));
}

export const PENDING_PLAN_MESSAGE = "Your payment is waiting for admin review.";

export function activePlanMessage(endsAt: Date) {
  return `You have an active plan until ${manilaLongDate(endsAt)}. You can choose a new plan after it ends.`;
}
