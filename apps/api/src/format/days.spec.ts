import { describe, expect, it } from "vitest";
import { activePlanMessage, daysRemaining, formatDays, PENDING_PLAN_MESSAGE } from "./days";

describe("formatDays", () => {
  it("uses a singular day only for 1", () => {
    expect(formatDays(0)).toBe("0 days");
    expect(formatDays(1)).toBe("1 day");
    expect(formatDays(2)).toBe("2 days");
  });

  it("counts remaining Manila calendar days", () => {
    const now = new Date("2026-12-01T02:00:00.000Z");
    expect(daysRemaining(new Date("2026-12-01T16:00:00.000Z"), now)).toBe(1);
    expect(daysRemaining(new Date("2026-11-30T16:00:00.000Z"), now)).toBe(0);
  });

  it("keeps the plan-lock sentences stable", () => {
    expect(PENDING_PLAN_MESSAGE).toBe("Your payment is waiting for admin review.");
    expect(activePlanMessage(new Date("2026-12-15T04:00:00.000Z"))).toBe(
      "You have an active plan until Dec 15, 2026. You can choose a new plan after it ends.",
    );
  });
});
