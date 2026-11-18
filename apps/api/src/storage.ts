import { randomUUID } from "crypto";
import { BadRequestException, Injectable } from "@nestjs/common";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

const SITE_LIMIT = 5 * 1024 * 1024;
const PROFILE_LIMIT = 5 * 1024 * 1024;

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

@Injectable()
export class StorageService {
  private client: SupabaseClient | null = null;
  private clientAttempted = false;

  private getClient() {
    if (this.clientAttempted) return this.client;
    this.clientAttempted = true;
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) {
      this.client = null;
      return null;
    }
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return this.client;
  }

  async uploadQr(file: Express.Multer.File) {
    return this.upload(file, "qr");
  }

  async uploadProof(file: Express.Multer.File) {
    return this.upload(file, "proof");
  }

  private async upload(file: Express.Multer.File, folder: string) {
    const client = this.getClient();
    const bucket = process.env.QR_BUCKET || "training-payment-qr";
    const path = `${folder}/${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
    const label = folder === "proof" ? "payment proof" : "QR image";
    if (!client) {
      throw new BadRequestException(`Storage is not connected, so this ${label} cannot be saved. Check the Supabase storage settings and the training-payment-qr bucket.`);
    }
    const { error } = await client.storage.from(bucket).upload(path, file.buffer, {
      contentType: file.mimetype,
      upsert: true,
    });
    if (error) throw new BadRequestException(error.message || `Could not store the ${label}`);
    const { data } = client.storage.from(bucket).getPublicUrl(path);
    if (!data.publicUrl) {
      throw new BadRequestException(`The ${label} was stored but has no public address. Make the training-payment-qr bucket public.`);
    }
    return { path, publicUrl: data.publicUrl };
  }

  async deleteAuthUser(id: string) {
    const client = this.getClient();
    if (!client) {
      throw new BadRequestException("Login storage is not connected, so this account cannot be removed.");
    }
    const { error } = await client.auth.admin.deleteUser(id);
    if (!error) return;
    if (/not found/i.test(error.message || "")) return;
    throw new BadRequestException(error.message || "Could not remove this login");
  }

  getPublicUrl(path: string | null) {
    if (!path) return null;
    if (path.startsWith("http")) return path;
    const client = this.getClient();
    const bucket = process.env.QR_BUCKET || "training-payment-qr";
    if (!client) return null;
    return client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  private profileBucket() {
    return process.env.PROFILE_BUCKET || "profile-images";
  }

  profilePublicUrl(path: string | null) {
    if (!path) return null;
    if (path.startsWith("http")) return path;
    const client = this.getClient();
    if (!client) return null;
    return client.storage.from(this.profileBucket()).getPublicUrl(path).data.publicUrl;
  }

  async uploadProfileImage(file: Express.Multer.File, role: "member" | "trainer", profileId: string) {
    if (!file?.buffer?.length) throw new BadRequestException("Choose an image.");
    if (file.size > PROFILE_LIMIT || file.buffer.length > PROFILE_LIMIT) {
      throw new BadRequestException("Images must be 5 MB or smaller.");
    }
    const sniffed = sniffImage(file.buffer);
    if (!sniffed) throw new BadRequestException("Use a JPEG, PNG, or WebP image.");
    const client = this.getClient();
    if (!client) {
      throw new BadRequestException("Storage is not connected, so this photo cannot be saved. Check the profile-images bucket.");
    }
    const path = profileImagePath(role, profileId, sniffed.ext);
    const { error } = await client.storage.from(this.profileBucket()).upload(path, file.buffer, {
      contentType: sniffed.type,
      upsert: true,
    });
    if (error) throw new BadRequestException(error.message || "Could not store the photo");
    const publicUrl = this.profilePublicUrl(path);
    if (!publicUrl) throw new BadRequestException("The photo was stored but has no public address. Make the profile-images bucket public.");
    return { path, publicUrl };
  }

  async removeProfileImage(path: string | null) {
    if (!path || !/^(member|trainer)\/[0-9a-f-]+\.(jpg|png|webp)$/i.test(path)) return;
    const client = this.getClient();
    if (!client) return;
    await client.storage.from(this.profileBucket()).remove([path]);
  }

  private siteBucket() {
    return process.env.SITE_BUCKET || "site-images";
  }

  sitePublicUrl(path: string | null) {
    if (!path) return null;
    const client = this.getClient();
    if (!client) return null;
    return client.storage.from(this.siteBucket()).getPublicUrl(path).data.publicUrl;
  }

  async uploadSiteImage(file: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException("Choose an image.");
    if (file.size > SITE_LIMIT || file.buffer.length > SITE_LIMIT) {
      throw new BadRequestException("Images must be 5 MB or smaller.");
    }
    const sniffed = sniffImage(file.buffer);
    if (!sniffed) throw new BadRequestException("Use a JPEG, PNG, or WebP image.");
    const client = this.getClient();
    if (!client) {
      throw new BadRequestException("Storage is not connected, so this picture cannot be saved. Check the site-images bucket.");
    }
    const path = `${randomUUID()}${sniffed.ext}`;
    const { error } = await client.storage.from(this.siteBucket()).upload(path, file.buffer, {
      contentType: sniffed.type,
      upsert: false,
    });
    if (error) throw new BadRequestException(error.message || "Could not store the picture");
    const publicUrl = this.sitePublicUrl(path);
    if (!publicUrl) throw new BadRequestException("The picture was stored but has no public address. Make the site-images bucket public.");
    return { path, publicUrl };
  }

  async removeSiteImage(path: string | null) {
    if (!path) return;
    const client = this.getClient();
    if (!client) return;
    await client.storage.from(this.siteBucket()).remove([path]);
  }

  private certificateBucket() {
    return process.env.CERTIFICATE_BUCKET || "trainer-certificates";
  }

  async uploadCertificate(file: Express.Multer.File) {
    const sniffed = checkedCertificate(file);
    const client = this.getClient();
    if (!client) {
      throw new BadRequestException("Storage is not connected, so this certificate cannot be saved. Check the trainer-certificates bucket.");
    }
    const path = `${randomUUID()}${sniffed.ext}`;
    const { error } = await client.storage.from(this.certificateBucket()).upload(path, file.buffer, {
      contentType: sniffed.type,
      upsert: false,
    });
    if (error) throw new BadRequestException(error.message || "Could not store the certificate");
    return { path };
  }

  async certificateSignedUrl(path: string) {
    const client = this.getClient();
    if (!client) {
      throw new BadRequestException("Storage is not connected, so this file cannot be opened.");
    }
    const { data, error } = await client.storage.from(this.certificateBucket()).createSignedUrl(path, 60);
    if (error || !data?.signedUrl) {
      throw new BadRequestException("This file could not be opened. Try again.");
    }
    return data.signedUrl;
  }

  async removeCertificate(path: string | null) {
    if (!path || !/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(path)) return;
    const client = this.getClient();
    if (!client) return;
    await client.storage.from(this.certificateBucket()).remove([path]);
  }
}

const CERTIFICATE_LIMIT = 5 * 1024 * 1024;

export function checkedCertificate(file: Express.Multer.File | undefined) {
  if (!file?.buffer?.length) throw new BadRequestException("Choose a JPG, PNG, WebP, or PDF file.");
  if (file.size > CERTIFICATE_LIMIT || file.buffer.length > CERTIFICATE_LIMIT) {
    throw new BadRequestException("Files must be 5 MB or smaller.");
  }
  const sniffed = sniffCertificate(file.buffer);
  if (!sniffed) throw new BadRequestException("Use a JPG, PNG, WebP, or PDF file.");
  return sniffed;
}
