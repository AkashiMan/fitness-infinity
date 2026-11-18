import { BadRequestException } from "@nestjs/common";
import { sniffCertificate } from "../storage";

export const CERTIFICATE_LIMIT = 5 * 1024 * 1024;
export const CERTIFICATE_MAX = 10;

export function assertCertificateFile(buffer: Buffer, size = buffer.length) {
  if (!buffer.length) throw new BadRequestException("Choose a JPG, PNG, WebP, or PDF file.");
  if (size > CERTIFICATE_LIMIT || buffer.length > CERTIFICATE_LIMIT) {
    throw new BadRequestException("Files must be 5 MB or smaller.");
  }
  const sniffed = sniffCertificate(buffer);
  if (!sniffed) throw new BadRequestException("Use a JPG, PNG, WebP, or PDF file.");
  return sniffed;
}

export function assertCertificateRoom(count: number) {
  if (count >= CERTIFICATE_MAX) {
    throw new BadRequestException("You can add up to 10 certificates.");
  }
}

export type PublicCertificateInput = {
  title: string;
  issuer: string;
  issuedOn: Date;
  status: string;
  showOnWebsite: boolean;
};

export type PublicCertificate = {
  title: string;
  issuer: string;
  year: number;
};

function scrub(value: string) {
  return value.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim().slice(0, 180);
}

export function publicCertificates(rows: PublicCertificateInput[]): PublicCertificate[] {
  return rows.flatMap((row) => {
    if (row.status !== "verified" || !row.showOnWebsite) return [];
    const title = scrub(row.title);
    const issuer = scrub(row.issuer);
    if (!title || !issuer) return [];
    return [{ title, issuer, year: row.issuedOn.getUTCFullYear() }];
  });
}

export function toPublicTrainer(trainer: {
  specialization: string;
  bio: string | null;
  profile: { fullName: string | null };
  certificates: PublicCertificateInput[];
}) {
  return {
    fullName: trainer.profile.fullName?.trim() || "Trainer",
    specialization: trainer.specialization,
    bio: trainer.bio,
    certificates: publicCertificates(trainer.certificates),
  };
}
