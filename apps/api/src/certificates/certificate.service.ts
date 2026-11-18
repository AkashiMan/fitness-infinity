import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma";
import { clearSiteCache } from "../site.controller";
import { StorageService } from "../storage";
import { assertCertificateRoom } from "./certificates.rules";

const EDITABLE = ["pending", "rejected"] as const;

function issuedDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new BadRequestException("Choose the date this certificate was finished.");
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new BadRequestException("Choose the date this certificate was finished.");
  }
  return date;
}

function clean(value: string, label: string) {
  const text = value.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
  if (!text) throw new BadRequestException(`Add the ${label}.`);
  if (text.length > 120) throw new BadRequestException(`Keep the ${label} under 120 characters.`);
  return text;
}

@Injectable()
export class CertificateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async trainerFor(userId: string) {
    const trainer = await this.prisma.trainer.findUnique({ where: { profileId: userId } });
    if (!trainer) throw new ForbiddenException("You cannot access this workspace");
    return trainer;
  }

  async listForTrainer(userId: string) {
    const trainer = await this.trainerFor(userId);
    return this.prisma.trainerCertificate.findMany({
      where: { trainerId: trainer.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        issuer: true,
        issuedOn: true,
        status: true,
        rejectReason: true,
        showOnWebsite: true,
        createdAt: true,
      },
    });
  }

  async create(userId: string, input: { title: string; issuer: string; issuedOn: string }, file: Express.Multer.File) {
    const trainer = await this.trainerFor(userId);
    const count = await this.prisma.trainerCertificate.count({ where: { trainerId: trainer.id } });
    assertCertificateRoom(count);
    const stored = await this.storage.uploadCertificate(file);
    try {
      return await this.prisma.trainerCertificate.create({
        data: {
          trainerId: trainer.id,
          title: clean(input.title, "title"),
          issuer: clean(input.issuer, "issuer"),
          issuedOn: issuedDate(input.issuedOn),
          fileStoragePath: stored.path,
        },
        select: { id: true, title: true, issuer: true, issuedOn: true, status: true, rejectReason: true, showOnWebsite: true },
      });
    } catch (error) {
      await this.storage.removeCertificate(stored.path);
      throw error;
    }
  }

  async update(userId: string, id: string, input: { title: string; issuer: string; issuedOn: string }, file?: Express.Multer.File) {
    const trainer = await this.trainerFor(userId);
    const row = await this.owned(trainer.id, id);
    if (!EDITABLE.includes(row.status as (typeof EDITABLE)[number])) {
      throw new BadRequestException("Verified certificates stay as they are. Ask an admin if something needs to change.");
    }
    let path = row.fileStoragePath;
    let previous: string | null = null;
    if (file) {
      const stored = await this.storage.uploadCertificate(file);
      path = stored.path;
      previous = row.fileStoragePath;
    }
    try {
      const saved = await this.prisma.trainerCertificate.update({
        where: { id: row.id },
        data: {
          title: clean(input.title, "title"),
          issuer: clean(input.issuer, "issuer"),
          issuedOn: issuedDate(input.issuedOn),
          fileStoragePath: path,
          status: "pending",
          rejectReason: null,
          showOnWebsite: false,
          reviewedById: null,
          reviewedAt: null,
        },
        select: { id: true, title: true, issuer: true, issuedOn: true, status: true, rejectReason: true, showOnWebsite: true },
      });
      if (previous) await this.storage.removeCertificate(previous);
      clearSiteCache();
      return saved;
    } catch (error) {
      if (previous) await this.storage.removeCertificate(path);
      throw error;
    }
  }

  async remove(userId: string, id: string) {
    const trainer = await this.trainerFor(userId);
    const row = await this.owned(trainer.id, id);
    if (!EDITABLE.includes(row.status as (typeof EDITABLE)[number])) {
      throw new BadRequestException("Verified certificates stay as they are. Ask an admin if something needs to change.");
    }
    await this.storage.removeCertificate(row.fileStoragePath);
    await this.prisma.trainerCertificate.delete({ where: { id: row.id } });
    clearSiteCache();
    return { ok: true };
  }

  async fileForTrainer(userId: string, id: string) {
    const trainer = await this.trainerFor(userId);
    const row = await this.owned(trainer.id, id);
    return { url: await this.storage.certificateSignedUrl(row.fileStoragePath) };
  }

  async listForAdmin() {
    const rows = await this.prisma.trainerCertificate.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        title: true,
        issuer: true,
        issuedOn: true,
        status: true,
        rejectReason: true,
        showOnWebsite: true,
        createdAt: true,
        trainer: {
          select: {
            isActive: true,
            showOnWebsite: true,
            profile: { select: { fullName: true, email: true } },
          },
        },
      },
    });
    const rank: Record<string, number> = { pending: 0, verified: 1, rejected: 2 };
    rows.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.createdAt.getTime() - a.createdAt.getTime());
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      issuer: row.issuer,
      issuedOn: row.issuedOn,
      status: row.status,
      rejectReason: row.rejectReason,
      showOnWebsite: row.showOnWebsite,
      trainerName: row.trainer.profile.fullName?.trim() || row.trainer.profile.email,
      trainerOnWebsite: row.trainer.isActive && row.trainer.showOnWebsite,
    }));
  }

  pendingCount() {
    return this.prisma.trainerCertificate.count({ where: { status: "pending" } }).then((count) => ({ count }));
  }

  async fileForAdmin(id: string) {
    const row = await this.prisma.trainerCertificate.findUnique({ where: { id }, select: { fileStoragePath: true } });
    if (!row) throw new NotFoundException("That certificate was not found.");
    return { url: await this.storage.certificateSignedUrl(row.fileStoragePath) };
  }

  async verify(actor: AuthUser, id: string) {
    const row = await this.prisma.trainerCertificate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("That certificate was not found.");
    const saved = await this.prisma.trainerCertificate.update({
      where: { id },
      data: {
        status: "verified",
        rejectReason: null,
        reviewedById: actor.id,
        reviewedAt: new Date(),
      },
      select: { id: true, status: true, showOnWebsite: true },
    });
    clearSiteCache();
    return saved;
  }

  async reject(actor: AuthUser, id: string, reason: string) {
    const note = reason.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
    if (!note) throw new BadRequestException("Add a reason so the trainer knows what to fix.");
    if (note.length > 300) throw new BadRequestException("Keep the reason under 300 characters.");
    const row = await this.prisma.trainerCertificate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("That certificate was not found.");
    const saved = await this.prisma.trainerCertificate.update({
      where: { id },
      data: {
        status: "rejected",
        rejectReason: note,
        showOnWebsite: false,
        reviewedById: actor.id,
        reviewedAt: new Date(),
      },
      select: { id: true, status: true, rejectReason: true, showOnWebsite: true },
    });
    clearSiteCache();
    return saved;
  }

  async setWebsite(id: string, showOnWebsite: boolean) {
    const row = await this.prisma.trainerCertificate.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("That certificate was not found.");
    if (showOnWebsite && row.status !== "verified") {
      throw new BadRequestException("Verify the certificate before showing it on the website.");
    }
    const saved = await this.prisma.trainerCertificate.update({
      where: { id },
      data: { showOnWebsite },
      select: { id: true, status: true, showOnWebsite: true },
    });
    clearSiteCache();
    return saved;
  }

  private async owned(trainerId: string, id: string) {
    const row = await this.prisma.trainerCertificate.findUnique({ where: { id } });
    if (!row || row.trainerId !== trainerId) throw new NotFoundException("That certificate was not found.");
    return row;
  }
}
