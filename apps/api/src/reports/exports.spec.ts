import { Reflector } from "@nestjs/core";
import { describe, expect, it } from "vitest";
import { Workbook } from "exceljs";
import { ROLES_KEY } from "../auth/auth.decorators";
import { ExportsController } from "./exports.controller";
import { attendanceCsv, membersCsv, plansCsv, type MemberExport } from "./exports.format";
import { membersWorkbook } from "./excel";

const when = new Date("2026-12-01T02:00:00.000Z");

describe("panel exports", () => {
  const member: MemberExport = {
    id: "m1",
    name: "=cmd",
    email: "ana@gym.test",
    plan: "Monthly",
    startsAt: when,
    endsAt: when,
    status: "Active",
    registeredAt: when,
  };

  it("writes the member columns and prefixes a formula", () => {
    const csv = membersCsv([member]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("\"Member ID\",\"Full Name\",\"Email\",\"Membership Plan\",\"Start\",\"Expiration\",\"Status\",\"Registration Date\"");
    expect(csv).toContain("\"'=cmd\"");
    expect(csv).toContain("2026-12-01");
    expect(csv).toContain("\r\n");
  });

  it("maps attendance from the stored snapshot and keeps plan duration words", () => {
    const attendance = attendanceCsv([{
      id: "a1",
      memberId: "m1",
      memberName: "+name",
      checkedInAt: when,
      method: "qr",
      membershipStatus: "Active until Dec 1, 2026",
    }, {
      id: "a2",
      memberId: "m2",
      memberName: "Bea",
      checkedInAt: when,
      method: "manual",
      membershipStatus: "Expired",
    }]);
    expect(attendance).toContain("\"Attendance Method\",\"Membership at check-in\"");
    expect(attendance).toContain("QR Code");
    expect(attendance).toContain("Manual");
    expect(attendance).toContain("Active until Dec 1, 2026");
    expect(attendance).toContain("Expired");
    expect(attendance).not.toContain("Present with active membership");
    expect(attendance).toContain("'+name");
    const plans = plansCsv([{ id: "p1", name: "Day Pass", pricePhp: 150, durationDays: 1, active: true }]);
    expect(plans).toContain("1 day");
    expect(plans).toContain(",150,");
  });

  it("keeps the member workbook header frozen", async () => {
    const book = new Workbook();
    await book.xlsx.load(await membersWorkbook([member]) as never);
    const sheet = book.getWorksheet("Members");
    const header = [1, 2, 3, 4].map((column) => sheet?.getRow(1).getCell(column).value);
    expect(header).toEqual(["Registration Date", "Full Name", "Email", "Membership Plan"]);
    expect(sheet?.getRow(1).getCell(5).value).toBeNull();
    expect(sheet?.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(sheet?.getRow(2).getCell(2).value).toBe("'=cmd");
    expect(sheet?.getRow(2).getCell(4).value).toBe("Monthly");
  });

  it("keeps exports on the admin role", () => {
    const roles = new Reflector().get<string[]>(ROLES_KEY, ExportsController);
    expect(roles).toEqual(["admin"]);
  });
});
