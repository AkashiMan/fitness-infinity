import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(url || "https://example.supabase.co", key || "public-anon-key");

const SIGNUP_CODE_KEY = "fi-signup-code";

export function beginSignupCode() {
  sessionStorage.setItem(SIGNUP_CODE_KEY, "1");
}

export function awaitingSignupCode() {
  return sessionStorage.getItem(SIGNUP_CODE_KEY) === "1";
}

export function finishSignupCode() {
  sessionStorage.removeItem(SIGNUP_CODE_KEY);
}
