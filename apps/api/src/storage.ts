import { createHash, createHmac, randomUUID, timingSafeEqual } from "crypto";
import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "./prisma";
import { authSecret } from "./auth/tokens";

const SITE_LIMIT = 5 * 1024 * 1024;
const PROFILE_LIMIT = 5 * 1024 * 1024;
const CERTIFICATE_LIMIT = 5 * 1024 * 1024;
const PACKET_HEADROOM = 64 * 1024;

export const PUBLIC_BUCKETS = new Set(["training-payment-qr", "profile-images", "site-images"]);

export function profileImagePath(role: "member" | "trainer", profileId: string, ext: string) {
  return `${role}/${profileId}${ext}`;
}

export function sniffCertificate(buffer: Buffer) {
  const image = sniffImage(buffer);
  if (image) return image;
  if (buffer.length >= 5 && buffer.toString("ascii", 0, 5) === "%PDF-") {
    return { ext: ".pdf", type: "application/pdf" };
  }
  return null;
}

export function sniffImage(buffer: Buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: ".jpg", type: "image/jpeg" };
  }
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { ext: ".png", type: "image/png" };
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { ext: ".webp", type: "image/webp" };
  }
  return null;
}

export function fileTicket(bucket: string, path: string, seconds = 60) {
  const secret = authSecret();
  if (!secret) throw new BadRequestException("Storage is not connected, so this file cannot be opened.");
  const exp = Math.floor(Date.now() / 1000) + seconds;
  const sig = createHmac("sha256", secret).update(`${bucket}\n${path}\n${exp}`).digest("base64url");
  return `${exp}.${sig}`;
}

export function fileTicketValid(bucket: string, path: string, ticket: string) {
  const secret = authSecret();
  const dot = ticket.indexOf(".");
  if (!secret || dot <= 0) return false;
  const exp = ticket.slice(0, dot);
  const sig = ticket.slice(dot + 1);
  if (!/^\d+$/.test(exp) || Number(exp) < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac("sha256", secret).update(`${bucket}\n${path}\n${exp}`).digest("base64url");
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function fileUrl(bucket: string, path: string, ticket?: string) {
  const params = new URLSearchParams({ bucket, path });
  if (ticket) params.set("ticket", ticket);
  const relative = `/api/files?${params.toString()}`;
  const origin = (process.env.PUBLIC_API_ORIGIN || "").replace(/\/$/, "");
  return origin ? `${origin}${relative}` : relative;
}

@Injectable()
export class StorageService {
  private packetLimit: number | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async uploadQr(file: Express.Multer.File) {
    return this.upload(file, "qr");
  }

  async uploadProof(file: Express.Multer.File) {
    return this.upload(file, "proof");
  }

  private async upload(file: Express.Multer.File, folder: string) {
    const bucket = process.env.QR_BUCKET || "training-payment-qr";
    const path = `${folder}/${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
    const label = folder === "proof" ? "payment proof" : "QR image";
    await this.saveObject(bucket, path, file.buffer, file.mimetype || "application/octet-stream", label);
    return { path, publicUrl: fileUrl(bucket, path) };
  }

  async deleteAuthUser(id: string) {
    await this.prisma.loginAccount.deleteMany({ where: { id } });
  }

  getPublicUrl(path: string | null) {
    if (!path) return null;
    if (path.startsWith("http") || path.startsWith("/api/files")) return path;
    const bucket = process.env.QR_BUCKET || "training-payment-qr";
    return fileUrl(bucket, path);
  }

  private profileBucket() {
    return process.env.PROFILE_BUCKET || "profile-images";
  }

  profilePublicUrl(path: string | null) {
    if (!path) return null;
    if (path.startsWith("http") || path.startsWith("/api/files")) return path;
    return fileUrl(this.profileBucket(), path);
  }

  async uploadProfileImage(file: Express.Multer.File, role: "member" | "trainer", profileId: string) {
    if (!file?.buffer?.length) throw new BadRequestException("Choose an image.");
    if (file.size > PROFILE_LIMIT || file.buffer.length > PROFILE_LIMIT) {
      throw new BadRequestException("Images must be 5 MB or smaller.");
    }
    const sniffed = sniffImage(file.buffer);
    if (!sniffed) throw new BadRequestException("Use a JPEG, PNG, or WebP image.");
    const path = profileImagePath(role, profileId, sniffed.ext);
    await this.saveObject(this.profileBucket(), path, file.buffer, sniffed.type, "photo");
    const publicUrl = this.profilePublicUrl(path);
    if (!publicUrl) throw new BadRequestException("The photo was stored but has no public address.");
    return { path, publicUrl };
  }

  async removeProfileImage(path: string | null) {
    if (!path || !/^(member|trainer)\/[0-9a-f-]+\.(jpg|png|webp)$/i.test(path)) return;
    await this.prisma.storedFile.deleteMany({ where: { bucket: this.profileBucket(), path } });
  }

  private siteBucket() {
    return process.env.SITE_BUCKET || "site-images";
  }

  sitePublicUrl(path: string | null) {
    if (!path) return null;
    if (path.startsWith("http") || path.startsWith("/api/files")) return path;
    return fileUrl(this.siteBucket(), path);
  }

  async uploadSiteImage(file: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException("Choose an image.");
    if (file.size > SITE_LIMIT || file.buffer.length > SITE_LIMIT) {
      throw new BadRequestException("Images must be 5 MB or smaller.");
    }
    const sniffed = sniffImage(file.buffer);
    if (!sniffed) throw new BadRequestException("Use a JPEG, PNG, or WebP image.");
    const path = `${randomUUID()}${sniffed.ext}`;
    await this.saveObject(this.siteBucket(), path, file.buffer, sniffed.type, "picture");
    const publicUrl = this.sitePublicUrl(path);
    if (!publicUrl) throw new BadRequestException("The picture was stored but has no public address.");
    return { path, publicUrl };
  }

  async removeSiteImage(path: string | null) {
    if (!path) return;
    await this.prisma.storedFile.deleteMany({ where: { bucket: this.siteBucket(), path } });
  }

  private certificateBucket() {
    return process.env.CERTIFICATE_BUCKET || "trainer-certificates";
  }

  async uploadCertificate(file: Express.Multer.File) {
    const sniffed = checkedCertificate(file);
    const path = `${randomUUID()}${sniffed.ext}`;
    await this.saveObject(this.certificateBucket(), path, file.buffer, sniffed.type, "certificate");
    return { path };
  }

  async certificateSignedUrl(path: string) {
    const row = await this.prisma.storedFile.findUnique({
      where: { bucket_path: { bucket: this.certificateBucket(), path } },
      select: { id: true },
    });
    if (!row) throw new BadRequestException("This file could not be opened. Try again.");
    const ticket = fileTicket(this.certificateBucket(), path, 60);
    return fileUrl(this.certificateBucket(), path, ticket);
  }

  async removeCertificate(path: string | null) {
    if (!path || !/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(path)) return;
    await this.prisma.storedFile.deleteMany({ where: { bucket: this.certificateBucket(), path } });
  }

  private async saveObject(bucket: string, path: string, bytes: Buffer, contentType: string, label: string) {
    await this.assertPacketFits(bytes.length, label);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const payload = Uint8Array.from(bytes);
    await this.prisma.storedFile.upsert({
      where: { bucket_path: { bucket, path } },
      create: { bucket, path, contentType, byteLength: bytes.length, sha256, bytes: payload },
      update: { contentType, byteLength: bytes.length, sha256, bytes: payload },
    });
  }

  private async assertPacketFits(byteLength: number, label: string) {
    const limit = await this.readPacketLimit();
    if (byteLength + PACKET_HEADROOM >= limit) {
      throw new BadRequestException(`This ${label} is larger than the database can store.`);
    }
  }

  private async readPacketLimit() {
    if (this.packetLimit) return this.packetLimit;
    const rows = await this.prisma.$queryRaw<Array<{ packet: bigint | number }>>`SELECT @@max_allowed_packet AS packet`;
    const value = Number(rows[0]?.packet ?? 0);
    if (!Number.isFinite(value) || value <= PACKET_HEADROOM) {
      throw new BadRequestException("This file cannot be saved because the database packet limit could not be read.");
    }
    this.packetLimit = value;
    return value;
  }
}

export function checkedCertificate(file: Express.Multer.File | undefined) {
  if (!file?.buffer?.length) throw new BadRequestException("Choose a JPG, PNG, WebP, or PDF file.");
  if (file.size > CERTIFICATE_LIMIT || file.buffer.length > CERTIFICATE_LIMIT) {
    throw new BadRequestException("Files must be 5 MB or smaller.");
  }
  const sniffed = sniffCertificate(file.buffer);
  if (!sniffed) throw new BadRequestException("Use a JPG, PNG, WebP, or PDF file.");
  return sniffed;
}
