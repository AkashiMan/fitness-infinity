import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseFilters,
  UseInterceptors,
  ArgumentsHost,
  Catch,
  ExceptionFilter,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";
import { memoryStorage, MulterError } from "multer";
import type { Response } from "express";
import { CurrentUser, Roles } from "../auth/auth.decorators";
import { AuthUser } from "../auth/auth.types";
import { CertificateService } from "./certificate.service";

const FILE_LIMIT = 5 * 1024 * 1024;

class CertificateDto {
  @IsString() @MinLength(1) @MaxLength(120) title!: string;
  @IsString() @MinLength(1) @MaxLength(120) issuer!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) issuedOn!: string;
}

class RejectCertificateDto {
  @IsString() @MinLength(1) @MaxLength(300) reason!: string;
}

class WebsiteDto {
  @IsBoolean() showOnWebsite!: boolean;
}

class CertificatePatchDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(120) issuer?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) issuedOn?: string;
}

@Catch(MulterError)
class CertificateUploadFilter implements ExceptionFilter {
  catch(error: MulterError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const message = error.code === "LIMIT_FILE_SIZE" ? "Files must be 5 MB or smaller." : "That file could not be uploaded.";
    res.status(400).json({ message, statusCode: 400 });
  }
}

const upload = FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: FILE_LIMIT } });

@Controller("trainer/certificates")
@Roles("trainer")
@UseFilters(CertificateUploadFilter)
export class TrainerCertificateController {
  constructor(private readonly certificates: CertificateService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.certificates.listForTrainer(user.id);
  }

  @Post()
  @UseInterceptors(upload)
  create(@CurrentUser() user: AuthUser, @Body() body: CertificateDto, @UploadedFile() file: Express.Multer.File) {
    return this.certificates.create(user.id, body, file);
  }

  @Patch(":id")
  @UseInterceptors(upload)
  update(
    @CurrentUser() user: AuthUser,
    @Param("id") id: string,
    @Body() body: CertificatePatchDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!body.title || !body.issuer || !body.issuedOn) {
      throw new BadRequestException("Add the title, issuer, and the date it was finished.");
    }
    return this.certificates.update(user.id, id, { title: body.title, issuer: body.issuer, issuedOn: body.issuedOn }, file);
  }

  @Delete(":id")
  remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.certificates.remove(user.id, id);
  }

  @Get(":id/file")
  file(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.certificates.fileForTrainer(user.id, id);
  }
}

@Controller("admin/certificates")
@Roles("admin")
export class AdminCertificateController {
  constructor(private readonly certificates: CertificateService) {}

  @Get("pending-count")
  pendingCount() {
    return this.certificates.pendingCount();
  }

  @Get()
  list() {
    return this.certificates.listForAdmin();
  }

  @Get(":id/file")
  file(@Param("id") id: string) {
    return this.certificates.fileForAdmin(id);
  }

  @Post(":id/verify")
  verify(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.certificates.verify(user, id);
  }

  @Post(":id/reject")
  reject(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: RejectCertificateDto) {
    return this.certificates.reject(user, id, body.reason);
  }

  @Patch(":id")
  website(@Param("id") id: string, @Body() body: WebsiteDto) {
    return this.certificates.setWebsite(id, body.showOnWebsite);
  }
}
