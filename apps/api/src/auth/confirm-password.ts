import { BadRequestException } from "@nestjs/common";
import { createClient } from "@supabase/supabase-js";

export async function confirmPassword(email: string, password: string | undefined) {
  const given = password?.trim() || "";
  if (!given) throw new BadRequestException("Enter your password to continue.");
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !publishableKey) throw new BadRequestException("Auth is not configured");
  const client = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: given });
  if (error) throw new BadRequestException("Password is incorrect.");
}
