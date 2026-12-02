import { BadRequestException } from "@nestjs/common";
import { activePlanMessage, PENDING_PLAN_MESSAGE } from "./days";

export function planPurchaseBlock(
  rows: { status: string; startsAt: Date; endsAt: Date }[],
  now = new Date(),
) {
  const active = rows.find((row) => row.status === "active" && row.startsAt <= now && row.endsAt >= now);
  if (active) return activePlanMessage(active.endsAt);
  if (rows.some((row) => row.status === "pending")) return PENDING_PLAN_MESSAGE;
  return null;
}

export function assertPlanPurchase(
  rows: { status: string; startsAt: Date; endsAt: Date }[],
  now = new Date(),
) {
  const message = planPurchaseBlock(rows, now);
  if (message) throw new BadRequestException(message);
}
