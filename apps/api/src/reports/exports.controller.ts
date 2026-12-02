import { Controller, Get, Header, NotFoundException, Param, Query, Res, StreamableFile } from "@nestjs/common";
import { IsIn, IsOptional, Matches } from "class-validator";
import type { Response } from "express";
import { Roles } from "../auth/auth.decorators";
import { ExportsService } from "./exports.service";

class ExportQuery {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsIn(["csv", "xlsx"]) format?: "csv" | "xlsx";
}

const KINDS = ["members", "trainers", "appointments", "attendance", "plans"] as const;
type Kind = (typeof KINDS)[number];

function kindOf(value: string): Kind {
  if ((KINDS as readonly string[]).includes(value)) return value as Kind;
  throw new NotFoundException("That export is not available");
}

@Controller("admin/exports")
@Roles("admin")
export class ExportsController {
  constructor(private readonly exports: ExportsService) {}

  @Get("members")
  async members(@Query() query: ExportQuery) {
    return { count: (await this.exports.members(query.from, query.to)).length };
  }

  @Get("trainers")
  async trainers() {
    return { count: (await this.exports.trainers()).length };
  }

  @Get("appointments")
  async appointments(@Query() query: ExportQuery) {
    return { count: (await this.exports.appointments(query.from, query.to)).length };
  }

  @Get("attendance")
  async attendance(@Query() query: ExportQuery) {
    return { count: (await this.exports.attendance(query.from, query.to)).length };
  }

  @Get("plans")
  async plans() {
    return { count: (await this.exports.plans()).length };
  }

  @Get(":kind/file")
  @Header("Content-Type", "application/octet-stream")
  async file(
    @Param("kind") kind: string,
    @Query() query: ExportQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ext = query.format === "xlsx" ? "xlsx" : "csv";
    const file = await this.exports.file(kindOf(kind), ext, query.from, query.to);
    res.setHeader("Content-Type", ext === "xlsx"
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${file.filename}"`);
    res.setHeader("X-Report-Rows", String(file.rows));
    return new StreamableFile(file.body);
  }
}
