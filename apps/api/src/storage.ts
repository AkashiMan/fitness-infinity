import { Injectable } from "@nestjs/common";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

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
    if (!client) {
      return { path, publicUrl: null as string | null };
    }
    const { error } = await client.storage.from(bucket).upload(path, file.buffer, {
      contentType: file.mimetype,
      upsert: true,
    });
    if (error) throw error;
    const { data } = client.storage.from(bucket).getPublicUrl(path);
    return { path, publicUrl: data.publicUrl };
  }

  getPublicUrl(path: string | null) {
    if (!path) return null;
    if (path.startsWith("http")) return path;
    const client = this.getClient();
    const bucket = process.env.QR_BUCKET || "training-payment-qr";
    if (!client) return null;
    return client.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }
}
