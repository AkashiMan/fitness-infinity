import { Workbook, type Worksheet } from "exceljs";
import { manilaExcelDate, manilaStamp } from "./range";
import { ReportData, roundMoney, safeText, statusWords } from "./format";
import type { MemberExport } from "./exports.format";

const PESO = '"₱"#,##0.00';
const WHEN = "yyyy-mm-dd hh:mm";

function pageSetup(sheet: Worksheet) {
  sheet.pageSetup = {
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  };
}

function paintHeader(sheet: Worksheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FF0F172A" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFACC15" } };
  header.alignment = { wrapText: true, vertical: "middle" };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  if (sheet.columnCount > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: sheet.columnCount },
    };
  }
  pageSetup(sheet);
}

function fitColumns(sheet: Worksheet) {
  sheet.columns.forEach((column) => {
    let width = 12;
    column.eachCell?.({ includeEmpty: false }, (cell) => {
      const value = cell.value;
      let text = "";
      if (value instanceof Date) text = "yyyy-mm-dd hh:mm";
      else if (typeof value === "number") text = "₱#,##0.00";
      else if (value && typeof value === "object" && "formula" in value) text = "₱#,##0.00";
      else text = String(value ?? "");
      width = Math.max(width, Math.min(42, text.length + 2));
      if (typeof value === "string") cell.alignment = { wrapText: true, vertical: "top" };
      if (typeof value === "number") cell.alignment = { ...cell.alignment, horizontal: "right" };
    });
    column.width = width;
  });
}

function text(value: string) {
  return safeText(value);
}

function addWhen(sheet: Worksheet, row: number, column: number, date: Date) {
  const cell = sheet.getCell(row, column);
  cell.value = manilaExcelDate(date);
  cell.numFmt = WHEN;
}

function addMoney(sheet: Worksheet, row: number, column: number, amount: number) {
  const cell = sheet.getCell(row, column);
  cell.value = roundMoney(amount);
  cell.numFmt = PESO;
  cell.alignment = { horizontal: "right" };
}

function addCount(sheet: Worksheet, row: number, column: number, count: number) {
  const cell = sheet.getCell(row, column);
  cell.value = count;
  cell.alignment = { horizontal: "right" };
}

function totalLabel(sheet: Worksheet, row: number, column: number) {
  const cell = sheet.getCell(row, column);
  cell.value = "Total";
  cell.font = { bold: true };
}

function totalFormula(sheet: Worksheet, row: number, column: number, letter: string, firstData: number, lastData: number, money: boolean) {
  const cell = sheet.getCell(row, column);
  if (lastData >= firstData) cell.value = { formula: `SUM(${letter}${firstData}:${letter}${lastData})` };
  else cell.value = 0;
  cell.font = { bold: true };
  cell.alignment = { horizontal: "right" };
  if (money) cell.numFmt = PESO;
}

export async function reportWorkbook(data: ReportData) {
  const workbook = new Workbook();
  workbook.creator = "Fitness Infinity";
  const stamp = manilaStamp(data.generatedAt);

  const summary = workbook.addWorksheet("Summary");
  summary.addRow(["Report", data.title]);
  summary.addRow(["Filter", data.filterLabel]);
  summary.addRow(["Status", data.statusLabel]);
  summary.addRow(["Trainer", data.trainerLabel]);
  summary.addRow(["Plan", data.planLabel]);
  summary.addRow(["Generated", `${stamp.date} ${stamp.time}`]);
  summary.addRow(["Verified payments", data.headline.verifiedPayments]);
  summary.addRow(["Revenue", data.headline.revenuePhp]);
  summary.addRow(["Refunds queued", data.headline.refundsQueuedPhp]);
  summary.addRow(["Refunds sent", data.headline.refundsSentPhp]);
  summary.getColumn(1).font = { bold: true };
  summary.getCell("B8").numFmt = PESO;
  summary.getCell("B9").numFmt = PESO;
  summary.getCell("B10").numFmt = PESO;
  summary.getCell("B7").alignment = { horizontal: "right" };
  pageSetup(summary);
  fitColumns(summary);

  const memberships = workbook.addWorksheet("Membership revenue");
  memberships.addRow(["Date", "Member", "Plan", "Amount", "Source"]);
  data.memberships.forEach((row, index) => {
    const line = index + 2;
    addWhen(memberships, line, 1, row.at);
    memberships.getCell(line, 2).value = text(row.memberName);
    memberships.getCell(line, 3).value = text(row.plan);
    addMoney(memberships, line, 4, row.amountPhp);
    memberships.getCell(line, 5).value = text(row.source);
  });
  const membershipLast = data.memberships.length + 1;
  const membershipTotal = membershipLast + 1;
  totalLabel(memberships, membershipTotal, 3);
  totalFormula(memberships, membershipTotal, 4, "D", 2, membershipLast, true);
  paintHeader(memberships);
  fitColumns(memberships);

  const sessions = workbook.addWorksheet("Session revenue");
  sessions.addRow(["Date", "Member", "Trainer", "Amount"]);
  data.sessions.forEach((row, index) => {
    const line = index + 2;
    addWhen(sessions, line, 1, row.at);
    sessions.getCell(line, 2).value = text(row.memberName);
    sessions.getCell(line, 3).value = text(row.trainerName);
    addMoney(sessions, line, 4, row.amountPhp);
  });
  const sessionLast = data.sessions.length + 1;
  const sessionTotal = sessionLast + 1;
  totalLabel(sessions, sessionTotal, 3);
  totalFormula(sessions, sessionTotal, 4, "D", 2, sessionLast, true);
  paintHeader(sessions);
  fitColumns(sessions);

  const refunds = workbook.addWorksheet("Refunds");
  refunds.addRow(["Date", "Member", "Amount", "Status"]);
  data.refunds.forEach((row, index) => {
    const line = index + 2;
    addWhen(refunds, line, 1, row.at);
    refunds.getCell(line, 2).value = text(row.memberName);
    addMoney(refunds, line, 3, row.amountPhp);
    refunds.getCell(line, 4).value = text(statusWords(row.status));
  });
  const refundLast = data.refunds.length + 1;
  const refundTotal = refundLast + 1;
  totalLabel(refunds, refundTotal, 2);
  totalFormula(refunds, refundTotal, 3, "C", 2, refundLast, true);
  paintHeader(refunds);
  fitColumns(refunds);

  const appointments = workbook.addWorksheet("Appointments");
  appointments.addRow(["Date", "Member", "Trainer", "Status", "Purpose"]);
  data.appointments.forEach((row, index) => {
    const line = index + 2;
    addWhen(appointments, line, 1, row.at);
    appointments.getCell(line, 2).value = text(row.memberName);
    appointments.getCell(line, 3).value = text(row.trainerName);
    appointments.getCell(line, 4).value = text(statusWords(row.status));
    appointments.getCell(line, 5).value = text(row.purpose);
  });
  const appointmentLast = data.appointments.length + 1;
  const appointmentTotal = appointmentLast + 1;
  totalLabel(appointments, appointmentTotal, 3);
  addCount(appointments, appointmentTotal, 4, data.appointments.length);
  appointments.getCell(appointmentTotal, 4).font = { bold: true };
  paintHeader(appointments);
  fitColumns(appointments);

  const members = workbook.addWorksheet("New members");
  members.addRow(["Date", "Name", "Email"]);
  data.newMembers.forEach((row, index) => {
    const line = index + 2;
    addWhen(members, line, 1, row.at);
    members.getCell(line, 2).value = text(row.name);
    members.getCell(line, 3).value = text(row.email);
  });
  const memberLast = data.newMembers.length + 1;
  const memberTotal = memberLast + 1;
  totalLabel(members, memberTotal, 2);
  addCount(members, memberTotal, 3, data.newMembers.length);
  members.getCell(memberTotal, 3).font = { bold: true };
  paintHeader(members);
  fitColumns(members);

  const plans = workbook.addWorksheet("Top plans");
  plans.addRow(["Plan", "Count", "Amount"]);
  data.topPlans.forEach((row, index) => {
    const line = index + 2;
    plans.getCell(line, 1).value = text(row.plan);
    addCount(plans, line, 2, row.count);
    addMoney(plans, line, 3, row.amountPhp);
  });
  const planLast = data.topPlans.length + 1;
  const planTotal = planLast + 1;
  totalLabel(plans, planTotal, 1);
  totalFormula(plans, planTotal, 2, "B", 2, planLast, false);
  totalFormula(plans, planTotal, 3, "C", 2, planLast, true);
  paintHeader(plans);
  fitColumns(plans);

  const trainers = workbook.addWorksheet("Trainer sessions");
  trainers.addRow(["Trainer", "Sessions"]);
  data.trainerSessions.forEach((row, index) => {
    const line = index + 2;
    trainers.getCell(line, 1).value = text(row.trainerName);
    addCount(trainers, line, 2, row.count);
  });
  const trainerLast = data.trainerSessions.length + 1;
  const trainerTotal = trainerLast + 1;
  totalLabel(trainers, trainerTotal, 1);
  totalFormula(trainers, trainerTotal, 2, "B", 2, trainerLast, false);
  paintHeader(trainers);
  fitColumns(trainers);

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function attendanceWorkbook(input: {
  title: string;
  filterLabel: string;
  generatedAt: Date;
  rows: { at: Date; name: string; email: string; status: string }[];
}) {
  const workbook = new Workbook();
  const summary = workbook.addWorksheet("Summary");
  summary.addRow(["Title", text(input.title)]);
  summary.addRow(["Filter", text(input.filterLabel)]);
  summary.addRow(["Generated", manilaStamp(input.generatedAt).date + " " + manilaStamp(input.generatedAt).time]);
  summary.addRow(["Check-ins", input.rows.length]);
  summary.getRow(1).font = { bold: true };

  const sheet = workbook.addWorksheet("Attendance");
  sheet.addRow(["Date", "Time", "Member", "Email", "Membership status"]);
  input.rows.forEach((row, index) => {
    const line = index + 2;
    addWhen(sheet, line, 1, row.at);
    sheet.getCell(line, 2).value = text(manilaStamp(row.at).time);
    sheet.getCell(line, 3).value = text(row.name);
    sheet.getCell(line, 4).value = text(row.email);
    sheet.getCell(line, 5).value = text(row.status);
  });
  const last = input.rows.length + 1;
  const total = last + 1;
  totalLabel(sheet, total, 3);
  addCount(sheet, total, 4, input.rows.length);
  sheet.getCell(total, 4).font = { bold: true };
  paintHeader(sheet);
  fitColumns(sheet);
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function membersWorkbook(rows: MemberExport[]) {
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet("Members");
  sheet.addRow(["Registration Date", "Full Name", "Email", "Membership Plan"]);
  rows.forEach((row, index) => {
    const line = index + 2;
    addWhen(sheet, line, 1, row.registeredAt);
    sheet.getCell(line, 2).value = text(row.name);
    sheet.getCell(line, 3).value = text(row.email);
    sheet.getCell(line, 4).value = text(row.plan);
  });
  paintHeader(sheet);
  fitColumns(sheet);
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
