import { createClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL as string) || "https://jupefiknakbtkkoxuasl.supabase.co";
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || "sb_publishable_5gpJBsMDJc_zU0msKHW3GQ_q4NK0115";

export const supabase = createClient(url, key);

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
