import { Controller, Get, Header, Query, Res, StreamableFile } from "@nestjs/common";
import { AppointmentStatus } from "@prisma/client";
import { IsIn, IsOptional, IsUUID, Matches } from "class-validator";
import type { Response } from "express";
import { Roles } from "../auth/auth.decorators";
import { ReportsService, type ReportFilters } from "./reports.service";
import { REPORT_PRESETS, type ReportPreset } from "./range";

const STATUSES: AppointmentStatus[] = [
  "awaiting_payment",
  "verifying",
  "paid",
  "approved",
  "completed",
  "no_show",
  "cancelled",
  "expired",
];

class ReportQueryDto {
  @IsOptional() @IsIn(REPORT_PRESETS) preset?: ReportPreset;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsIn(STATUSES) status?: AppointmentStatus;
  @IsOptional() @IsUUID() trainerId?: string;
  @IsOptional() @IsUUID() planId?: string;
}

function filtersOf(query: ReportQueryDto): ReportFilters {
  return {
    preset: query.preset,
    from: query.from,
    to: query.to,
    status: query.status,
    trainerId: query.trainerId,
    planId: query.planId,
  };
}

@Controller("admin")
@Roles("admin")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get("reports")
  view(@Query() query: ReportQueryDto) {
    return this.reports.view(filtersOf(query));
  }

  @Get("reports/export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async csv(@Query() query: ReportQueryDto, @Res({ passthrough: true }) res: Response) {
    const file = await this.reports.file(filtersOf(query), "csv");
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
    res.setHeader("X-Report-Rows", String(file.rows));
    return new StreamableFile(file.body);
  }

  @Get("reports/export.xlsx")
  @Header("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
  async xlsx(@Query() query: ReportQueryDto, @Res({ passthrough: true }) res: Response) {
    const file = await this.reports.file(filtersOf(query), "xlsx");
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
    res.setHeader("X-Report-Rows", String(file.rows));
    return new StreamableFile(file.body);
  }
}
