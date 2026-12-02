import { Body, Controller, Delete, Get, Header, HttpException, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, Res, StreamableFile } from "@nestjs/common";
import type { Request } from "express";
import { AttendanceMethod } from "@prisma/client";
import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import type { Response } from "express";
import { CurrentUser, Public, Roles } from "../auth/auth.decorators";
import { AuthUser } from "../auth/auth.types";
import { REPORT_PRESETS, type ReportPreset } from "../reports/range";
import { AttendanceService, type AttendanceQuery } from "./attendance.service";

class PageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

class ScanDto {
  @IsString() @MinLength(8) @MaxLength(500) token!: string;
}

class PublicCheckInDto extends ScanDto {
  @IsString() @MinLength(20) @MaxLength(200) deskToken!: string;
}

class DeskDeviceDto {
  @IsOptional() @IsString() @MaxLength(80) label?: string;
}

class ManualDto {
  @IsUUID() memberId!: string;
}

class DeleteDto {
  @IsString() @MinLength(3) @MaxLength(300) reason!: string;
}

class ListQuery {
  @IsOptional() @IsIn(REPORT_PRESETS) preset?: ReportPreset;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsString() @MaxLength(80) q?: string;
  @IsOptional() @IsIn(["qr", "manual"]) method?: AttendanceMethod;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

class CalendarQuery {
  @Matches(/^\d{4}-\d{2}$/) month!: string;
}

class ExportQuery extends ListQuery {
  @IsIn(["csv", "xlsx"]) format!: "csv" | "xlsx";
}

function filters(query: ListQuery): AttendanceQuery {
  return {
    preset: query.preset,
    from: query.from,
    to: query.to,
    q: query.q,
    method: query.method,
    page: query.page,
    pageSize: query.pageSize,
  };
}

@Controller("member/attendance")
@Roles("member")
export class MemberAttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get("token")
  token(@CurrentUser() user: AuthUser) {
    return this.attendance.token(user);
  }

  @Get("scan-access")
  scanAccess(@CurrentUser() user: AuthUser) {
    return this.attendance.memberScanAccess(user);
  }

  @Post("scan")
  memberScan(@CurrentUser() user: AuthUser, @Body() body: ScanDto) {
    return this.attendance.memberScan(user, body.token);
  }

  @Get()
  history(@CurrentUser() user: AuthUser, @Query() query: PageQuery) {
    return this.attendance.history(user, query.page || 1);
  }
}

@Controller("admin/attendance")
@Roles("admin")
export class AdminAttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post("scan")
  scan(@CurrentUser() user: AuthUser, @Body() body: ScanDto) {
    return this.attendance.scan(user, body.token);
  }

  @Post("manual")
  manual(@CurrentUser() user: AuthUser, @Body() body: ManualDto) {
    return this.attendance.manual(user, body.memberId);
  }

  @Post("desk-device")
  createDesk(@CurrentUser() user: AuthUser, @Body() body: DeskDeviceDto) {
    return this.attendance.createDeskDevice(user, body.label);
  }

  @Get("desk-devices")
  deskDevices(@CurrentUser() user: AuthUser) {
    return this.attendance.listDeskDevices(user);
  }

  @Post("desk-devices/:id/revoke")
  revokeDesk(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.attendance.revokeDeskDevice(user, id);
  }

  @Get("calendar")
  calendar(@CurrentUser() user: AuthUser, @Query() query: CalendarQuery) {
    return this.attendance.calendar(user, query.month);
  }

  @Get("export")
  @Header("Cache-Control", "no-store")
  async file(@CurrentUser() user: AuthUser, @Query() query: ExportQuery, @Res({ passthrough: true }) res: Response) {
    const result = await this.attendance.file(user, filters(query), query.format);
    const type = query.format === "csv"
      ? "text/csv; charset=utf-8"
      : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("X-Report-Rows", String(result.rows));
    return new StreamableFile(result.body);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListQuery) {
    return this.attendance.list(user, filters(query));
  }

  @Delete(":id")
  @Roles("super_admin")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: DeleteDto) {
    return this.attendance.remove(user, id, body.reason);
  }
}

const deskHits = new Map<string, number[]>();

@Public()
@Controller("public")
export class PublicCheckInController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post("check-in")
  checkIn(@Req() req: Request, @Body() body: PublicCheckInDto) {
    const address = req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const recent = (deskHits.get(address) || []).filter((at) => now - at < 60_000);
    if (recent.length >= 30) throw new HttpException("Too many check-ins. Try again in a minute.", HttpStatus.TOO_MANY_REQUESTS);
    recent.push(now);
    deskHits.set(address, recent);
    return this.attendance.deskScan(body.token, body.deskToken);
  }
}
