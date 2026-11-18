import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { Workbook } from "exceljs";
import { reportCsv, reportHeadline, safeText, toCsv, type ReportData } from "./format";
import { reportWorkbook } from "./excel";
import { manilaExcelDate, reportWindow } from "./range";

const generatedAt = new Date("2026-11-18T02:30:00.000Z");

function sample(): ReportData {
  return {
    title: "Fitness Infinity report",
    filterLabel: "Last 30 days",
    statusLabel: "All statuses",
    trainerLabel: "All trainers",
    planLabel: "All plans",
    generatedAt,
    headline: reportHeadline({
      sessionPhp: 100,
      sessionCount: 1,
      mayaPhp: 200,
      mayaCount: 1,
      staffPhp: 50,
      staffCount: 1,
      refundsQueuedPhp: 10,
      refundsSentPhp: 25,
    }),
    memberships: [{ at: generatedAt, memberName: "Ana", plan: "Monthly", amountPhp: 200, source: "Online payment" }],
    sessions: [{ at: generatedAt, memberName: "Ana", trainerName: "Leo", amountPhp: 100 }],
    refunds: [{ at: generatedAt, memberName: "=cmd", amountPhp: 25, status: "sent" }],
    appointments: [],
    newMembers: [{ at: generatedAt, name: "Ana", email: "ana@gym.test" }],
    topPlans: [{ plan: "Monthly", count: 1, amountPhp: 200 }],
    trainerSessions: [{ trainerName: "Leo", count: 1 }],
  };
}

describe("report dates", () => {
  const now = new Date("2026-02-28T16:30:00.000Z");

  it("uses Manila midnights for today, last month, and a custom range", () => {
    expect(reportWindow("today", now)).toMatchObject({
      from: new Date("2026-02-28T16:00:00.000Z"),
      to: new Date("2026-03-01T16:00:00.000Z"),
      label: "Today",
    });
    expect(reportWindow("7d", now).from.toISOString()).toBe("2026-02-22T16:00:00.000Z");
    expect(reportWindow("30d", now).from.toISOString()).toBe("2026-01-30T16:00:00.000Z");
    expect(reportWindow("month", now).from.toISOString()).toBe("2026-02-28T16:00:00.000Z");
    expect(reportWindow("last_month", now)).toMatchObject({
      from: new Date("2026-01-31T16:00:00.000Z"),
      to: new Date("2026-02-28T16:00:00.000Z"),
    });
    expect(reportWindow("custom", now, { from: "2026-01-15", to: "2026-01-16" })).toMatchObject({
      from: new Date("2026-01-14T16:00:00.000Z"),
      to: new Date("2026-01-16T16:00:00.000Z"),
    });
  });

  it("rejects a custom range without dates or with the end first", () => {
    expect(() => reportWindow("custom", now, {})).toThrow(BadRequestException);
    expect(() => reportWindow("custom", now, { from: "2026-02-02", to: "2026-02-01" })).toThrow(/start date/i);
  });
});

describe("report totals", () => {
  it("keeps revenue as sessions plus memberships minus refunds sent", () => {
    expect(reportHeadline({
      sessionPhp: 100,
      sessionCount: 1,
      mayaPhp: 200,
      mayaCount: 1,
      staffPhp: 50,
      staffCount: 1,
      refundsQueuedPhp: 10,
      refundsSentPhp: 25,
    })).toEqual({
      verifiedPayments: 3,
      revenuePhp: 325,
      refundsQueuedPhp: 10,
      refundsSentPhp: 25,
      refundTotalPhp: 35,
    });
  });
});

describe("csv export", () => {
  it("quotes text, uses CRLF, and prefixes formula characters", () => {
    const csv = toCsv([
      ["name", "=1+1"],
      ["plus", "+cmd"],
      ["minus", "-note"],
      ["at", "@cmd"],
      ["tab", "\tcmd"],
      ["quote", 'say "hi"'],
      ["amount", -2],
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.includes("\n") && !csv.includes("\r\n")).toBe(false);
    expect(csv).toContain(`"name","'=1+1"`);
    expect(csv).toContain(`"plus","'+cmd"`);
    expect(csv).toContain(`"minus","'-note"`);
    expect(csv).toContain(`"at","'@cmd"`);
    expect(csv).toContain(`"tab","'\tcmd"`);
    expect(csv).toContain(`"quote","say ""hi"""`);
    expect(csv).toContain(`"amount",-2`);
    expect(safeText("=1+1")).toBe("'=1+1");
  });

  it("includes names and the new member email, and not payment secrets", () => {
    const csv = reportCsv(sample());
    expect(csv).toContain("ana@gym.test");
    expect(csv).toContain("Ana");
    expect(csv).toContain("'=cmd");
    expect(csv).not.toContain("proof");
    expect(csv).not.toContain("password");
    expect(csv).not.toContain("account_details");
  });
});

describe("excel export", () => {
  it("writes a summary sheet, peso amounts, and Manila wall-clock dates", async () => {
    const buffer = await reportWorkbook(sample());
    const workbook = new Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(workbook.worksheets[0].name).toBe("Summary");
    expect(workbook.getWorksheet("Summary")?.getCell("A1").value).toBe("Report");
    const memberships = workbook.getWorksheet("Membership revenue");
    expect(memberships?.getCell("D1").font?.bold).toBe(true);
    expect(memberships?.getCell("D2").value).toBe(200);
    expect(memberships?.getCell("D2").numFmt).toBe('"₱"#,##0.00');
    const when = memberships?.getCell("A2").value;
    expect(when).toBeInstanceOf(Date);
    const wall = manilaExcelDate(generatedAt);
    expect((when as Date).getFullYear()).toBe(wall.getFullYear());
    expect((when as Date).getHours()).toBe(wall.getHours());
    expect(workbook.getWorksheet("New members")?.getCell("C2").value).toBe("ana@gym.test");
    expect(workbook.getWorksheet("Refunds")?.getCell("B2").value).toBe("'=cmd");
  });
});
