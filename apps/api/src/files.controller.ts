import { BadRequestException, Controller, Get, NotFoundException, Query, Res, StreamableFile, UnauthorizedException } from "@nestjs/common";
import type { Response } from "express";
import { Public } from "./auth/auth.decorators";
import { PrismaService } from "./prisma";
import { fileTicketValid, PUBLIC_BUCKETS } from "./storage";

const CERTIFICATE_BUCKET = "trainer-certificates";

@Public()
@Controller("files")
export class FilesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async open(
    @Query("bucket") bucket: string,
    @Query("path") path: string,
    @Query("ticket") ticket: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!bucket || !path || path.includes("..") || path.includes("\\") || path.startsWith("/")) {
      throw new BadRequestException("That file was not found");
    }
    const isPublic = PUBLIC_BUCKETS.has(bucket);
    const isCertificate = bucket === (process.env.CERTIFICATE_BUCKET || CERTIFICATE_BUCKET);
    if (!isPublic && !isCertificate) throw new NotFoundException("That file was not found");
    if (isCertificate && (!ticket || !fileTicketValid(bucket, path, ticket))) {
      throw new UnauthorizedException("This file could not be opened. Try again.");
    }
    const row = await this.prisma.storedFile.findUnique({ where: { bucket_path: { bucket, path } } });
    if (!row) throw new NotFoundException("That file was not found");
    res.setHeader("Content-Type", row.contentType || "application/octet-stream");
    res.setHeader("Content-Length", String(row.byteLength));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", isCertificate ? "private, no-store" : "public, max-age=3600");
    return new StreamableFile(Buffer.from(row.bytes));
  }
}
