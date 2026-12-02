import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseFilters,
  UseInterceptors,
  ExceptionFilter,
  ArgumentsHost,
  Catch,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { IsEmail, IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from "class-validator";
import { memoryStorage, MulterError } from "multer";
import type { Request, Response } from "express";
import { SiteImageKind } from "@prisma/client";
import { Public, Roles } from "./auth/auth.decorators";
import { toPublicTrainer } from "./certificates/certificates.rules";
import { PrismaService, textList } from "./prisma";
import { StorageService } from "./storage";

const WINDOW_MS = 60 * 1000;
const PUBLIC_LIMIT = 60;
const CACHE_MS = 60 * 1000;
const hits = new Map<string, number[]>();
let cached: { at: number; data: PublicSite } | null = null;

export function clearSiteCache() {
  cached = null;
}

type PublicImage = {
  kind: SiteImageKind;
  url: string;
  altText: string;
  caption: string | null;
  sortOrder: number;
};

type PublicSite = {
  settings: {
    heroTitle: string | null;
    heroSubtitle: string | null;
    aboutText: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    openingHours: string | null;
    facebookUrl: string | null;
    instagramUrl: string | null;
    mapUrl: string | null;
    gymName: string | null;
  };
  images: PublicImage[];
  plans: { name: string; description: string; benefits: string[]; durationDays: number; pricePhp: number }[];
  trainers: { fullName: string; specialization: string; bio: string | null; certificates: { title: string; issuer: string; year: number }[] }[];
  fees: {
    sessionFeePhp: number;
    cancellationRefundHours: number;
    noShowRefundPercent: number;
    paymentAccountName: string | null;
  };
};

function filled(value: unknown) {
  return value != null && String(value).trim() !== "";
}

function plain(value: unknown, max: number) {
  if (!filled(value)) return null;
  const text = String(value).replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
  if (!text) return null;
  if (text.length > max) throw new BadRequestException(`Keep this under ${max} characters.`);
  return text;
}

function httpsUrl(value: unknown) {
  const text = plain(value, 300);
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new BadRequestException("Links must start with https://");
  }
  if (url.protocol !== "https:") throw new BadRequestException("Links must start with https://");
  return url.toString();
}

function clientAddress(req: Request) {
  if (req.app.get("trust proxy")) return req.ip || req.socket?.remoteAddress || "unknown";
  return req.socket?.remoteAddress || "unknown";
}

function tooMany(key: string) {
  const now = Date.now();
  for (const [entry, times] of hits) {
    const recent = times.filter((at) => now - at < WINDOW_MS);
    if (recent.length === 0) hits.delete(entry);
    else if (recent.length !== times.length) hits.set(entry, recent);
  }
  const recent = hits.get(key) || [];
  if (recent.length >= PUBLIC_LIMIT) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

class SiteTextDto {
  @IsOptional() @ValidateIf((_, value) => filled(value)) @IsString() @MaxLength(140) heroTitle?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @IsString() @MaxLength(240) heroSubtitle?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @IsString() @MaxLength(4000) aboutText?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @IsString() @MaxLength(300) address?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @Matches(/^\+?[0-9][0-9().\-\s]{6,18}$/) phone?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @IsEmail() email?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @IsString() @MaxLength(300) openingHours?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @Matches(/^https:\/\/\S+$/i) facebookUrl?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @Matches(/^https:\/\/\S+$/i) instagramUrl?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @Matches(/^https:\/\/\S+$/i) mapUrl?: string;
  @IsOptional() @ValidateIf((_, value) => filled(value)) @IsString() @MaxLength(80) paymentAccountName?: string;
}

class GymInfoDto {
  @IsOptional() @IsString() @MaxLength(80) gymName?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
}

class SiteImageDto {
  @IsIn(["hero", "gallery", "login", "logo"]) kind!: SiteImageKind;
  @IsString() @MinLength(1) @MaxLength(180) altText!: string;
  @IsOptional() @IsString() @MaxLength(300) caption?: string;
}

class SiteImagePatchDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(180) altText?: string;
  @IsOptional() @ValidateIf((_, value) => value != null) @IsString() @MaxLength(300) caption?: string | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1000) sortOrder?: number;
}

@Catch(MulterError)
class UploadSizeFilter implements ExceptionFilter {
  catch(error: MulterError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const message = error.code === "LIMIT_FILE_SIZE" ? "Images must be 5 MB or smaller." : "That file could not be uploaded.";
    res.status(400).json({ message, statusCode: 400 });
  }
}

@Public()
@Controller("public")
export class PublicSiteController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Get("site")
  async site(@Req() req: Request) {
    if (tooMany(`site:${clientAddress(req)}`)) {
      throw new HttpException("Too many requests. Try again in a minute.", HttpStatus.TOO_MANY_REQUESTS);
    }
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;
    const data = await this.load();
    cached = { at: Date.now(), data };
    return data;
  }

  private async load(): Promise<PublicSite> {
    const [settings, images, plans, trainers, fees] = await Promise.all([
      this.prisma.siteSettings.findUnique({ where: { id: "default" } }),
      this.prisma.siteImage.findMany({ where: { isPublished: true }, orderBy: [{ kind: "asc" }, { sortOrder: "asc" }] }),
      this.prisma.membershipPlan.findMany({
        where: { isActive: true },
        orderBy: { durationDays: "asc" },
        select: { name: true, description: true, benefits: true, durationDays: true, pricePhp: true },
      }),
      this.prisma.trainer.findMany({
        where: { isActive: true, showOnWebsite: true, profile: { isActive: true } },
        orderBy: { createdAt: "asc" },
        select: {
          specialization: true,
          bio: true,
          profile: { select: { fullName: true } },
          certificates: {
            where: { status: "verified", showOnWebsite: true },
            orderBy: { issuedOn: "desc" },
            select: { title: true, issuer: true, issuedOn: true, status: true, showOnWebsite: true },
          },
        },
      }),
      this.prisma.gymSettings.findUnique({ where: { id: "default" } }),
    ]);
    return {
      settings: {
        heroTitle: settings?.heroTitle ?? null,
        heroSubtitle: settings?.heroSubtitle ?? null,
        aboutText: settings?.aboutText ?? null,
        address: settings?.address ?? null,
        phone: settings?.phone ?? null,
        email: settings?.email ?? null,
        openingHours: settings?.openingHours ?? null,
        facebookUrl: settings?.facebookUrl ?? null,
        instagramUrl: settings?.instagramUrl ?? null,
        mapUrl: settings?.mapUrl ?? null,
        gymName: settings?.gymName ?? null,
      },
      images: images.flatMap((image) => {
        const url = this.storage.sitePublicUrl(image.storagePath);
        if (!url) return [];
        return [{ kind: image.kind, url, altText: image.altText, caption: image.caption, sortOrder: image.sortOrder }];
      }),
      plans: plans.map((plan) => ({
        name: plan.name,
        description: plan.description,
        benefits: textList(plan.benefits),
        durationDays: plan.durationDays,
        pricePhp: Number(plan.pricePhp),
      })),
      trainers: trainers.map((trainer) => toPublicTrainer(trainer)),
      fees: {
        sessionFeePhp: Number(fees?.sessionFeePhp ?? 0),
        cancellationRefundHours: fees?.cancellationRefundHours ?? 0,
        noShowRefundPercent: fees?.noShowRefundPercent ?? 0,
        paymentAccountName: fees?.paymentAccountName ?? null,
      },
    };
  }
}

@Controller("admin/site")
@Roles("admin")
export class AdminSiteController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  async get() {
    const [settings, images, trainers, fees] = await Promise.all([
      this.prisma.siteSettings.findUnique({ where: { id: "default" } }),
      this.prisma.siteImage.findMany({ orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { createdAt: "asc" }] }),
      this.prisma.trainer.findMany({
        orderBy: { createdAt: "asc" },
        select: { id: true, isActive: true, showOnWebsite: true, profile: { select: { fullName: true } } },
      }),
      this.prisma.gymSettings.findUnique({ where: { id: "default" }, select: { paymentAccountName: true } }),
    ]);
    return {
      settings,
      paymentAccountName: fees?.paymentAccountName ?? null,
      images: images.map((image) => ({ ...image, url: this.storage.sitePublicUrl(image.storagePath) })),
      trainers: trainers.map((trainer) => ({
        id: trainer.id,
        fullName: trainer.profile.fullName || "Trainer",
        isActive: trainer.isActive,
        showOnWebsite: trainer.showOnWebsite,
      })),
    };
  }

  @Patch()
  async save(@Body() body: SiteTextDto) {
    const data = {
      heroTitle: plain(body.heroTitle, 140),
      heroSubtitle: plain(body.heroSubtitle, 240),
      aboutText: plain(body.aboutText, 4000),
      address: plain(body.address, 300),
      phone: plain(body.phone, 20),
      email: plain(body.email, 200)?.toLowerCase() ?? null,
      openingHours: plain(body.openingHours, 300),
      facebookUrl: httpsUrl(body.facebookUrl),
      instagramUrl: httpsUrl(body.instagramUrl),
      mapUrl: httpsUrl(body.mapUrl),
    };
    const [settings] = await this.prisma.$transaction([
      this.prisma.siteSettings.upsert({
        where: { id: "default" },
        create: { id: "default", ...data },
        update: data,
      }),
      this.prisma.gymSettings.update({
        where: { id: "default" },
        data: { paymentAccountName: plain(body.paymentAccountName, 80) },
      }),
    ]);
    clearSiteCache();
    return settings;
  }

  @Patch("gym")
  async gym(@Body() body: GymInfoDto) {
    const phone = plain(body.phone, 20);
    if (phone && !/^\+?[0-9][0-9().\-\s]{6,18}$/.test(phone)) {
      throw new BadRequestException("Enter a valid phone number.");
    }
    const email = plain(body.email, 200)?.toLowerCase() ?? null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new BadRequestException("Enter a valid email.");
    }
    const data = {
      gymName: plain(body.gymName, 80),
      address: plain(body.address, 300),
      phone,
      email,
    };
    const settings = await this.prisma.siteSettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...data },
      update: data,
    });
    clearSiteCache();
    return settings;
  }

  @Post("images")
  @UseFilters(UploadSizeFilter)
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  async upload(@UploadedFile() file: Express.Multer.File, @Body() body: SiteImageDto) {
    const altText = plain(body.altText, 180);
    if (!altText) throw new BadRequestException("Alt text is required.");
    const caption = plain(body.caption, 300);
    const uploaded = await this.storage.uploadSiteImage(file);
    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM gym_settings WHERE id = 'default' FOR UPDATE`;
        if (body.kind === "gallery") {
          const count = await tx.siteImage.count({ where: { kind: "gallery" } });
          if (count >= 8) throw new BadRequestException("The gallery already has 8 images.");
          const max = await tx.siteImage.aggregate({ where: { kind: "gallery" }, _max: { sortOrder: true } });
          const row = await tx.siteImage.create({
            data: {
              kind: "gallery",
              storagePath: uploaded.path,
              altText,
              caption,
              sortOrder: (max._max.sortOrder ?? -1) + 1,
            },
          });
          return { row, oldPaths: [] as string[] };
        }
        const old = await tx.siteImage.findMany({ where: { kind: body.kind } });
        const row = await tx.siteImage.create({
          data: { kind: body.kind, storagePath: uploaded.path, altText, caption, sortOrder: 0 },
        });
        if (old.length) await tx.siteImage.deleteMany({ where: { id: { in: old.map((image) => image.id) } } });
        return { row, oldPaths: old.map((image) => image.storagePath) };
      });
      for (const path of saved.oldPaths) await this.storage.removeSiteImage(path);
      clearSiteCache();
      return { ...saved.row, url: uploaded.publicUrl };
    } catch (error) {
      await this.storage.removeSiteImage(uploaded.path);
      throw error;
    }
  }

  @Patch("images/:id")
  async update(@Param("id") id: string, @Body() body: SiteImagePatchDto) {
    const current = await this.prisma.siteImage.findUnique({ where: { id } });
    if (!current) throw new BadRequestException("That picture was not found.");
    const data: { altText?: string; caption?: string | null; isPublished?: boolean; sortOrder?: number } = {};
    if (body.altText !== undefined) {
      const altText = plain(body.altText, 180);
      if (!altText) throw new BadRequestException("Alt text is required.");
      data.altText = altText;
    }
    if (body.caption !== undefined) data.caption = plain(body.caption, 300);
    if (body.isPublished !== undefined) data.isPublished = body.isPublished;
    if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;
    const row = await this.prisma.siteImage.update({ where: { id }, data });
    clearSiteCache();
    return { ...row, url: this.storage.sitePublicUrl(row.storagePath) };
  }

  @Delete("images/:id")
  async remove(@Param("id") id: string) {
    const current = await this.prisma.siteImage.findUnique({ where: { id } });
    if (!current) throw new BadRequestException("That picture was not found.");
    await this.prisma.siteImage.delete({ where: { id } });
    await this.storage.removeSiteImage(current.storagePath);
    clearSiteCache();
    return { ok: true };
  }
}
