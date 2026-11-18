import { Transform } from "class-transformer";
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export function trainerSharePhp(row: {
  status: string;
  payment?: { status?: string; amountPhp?: unknown; refund?: unknown } | null;
  cancellationRequest?: { status: string; trainerSharePhp?: unknown } | null;
}) {
  if (row.status !== "cancelled") return null;
  const fee = Number(row.payment?.amountPhp ?? 0);
  const request = row.cancellationRequest;
  if (request?.status === "approved") return Number(request.trainerSharePhp ?? 0);
  if (request?.status === "pending") return Number(request.trainerSharePhp ?? 0);
  if (request?.status === "denied") return fee;
  if (row.payment?.refund) return 0;
  if (row.payment?.status === "verified") return fee;
  return 0;
}

export function splitEmergencyFee(feePhp: number, percent: number) {
  const cents = Math.round(feePhp * 100);
  const trainerCents = Math.round((cents * percent) / 100);
  return {
    trainerSharePhp: trainerCents / 100,
    refundAmountPhp: (cents - trainerCents) / 100,
  };
}

function trimText({ value }: { value: unknown }) {
  return typeof value === "string" ? value.trim() : value;
}

export class CancelSessionDto {
  @Transform(trimText)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @IsBoolean()
  emergency?: boolean;
}

export class DenyCancellationDto {
  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MaxLength(300)
  denyNote?: string;
}
