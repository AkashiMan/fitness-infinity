import { createClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL as string) || "https://jupefiknakbtkkoxuasl.supabase.co";
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || "sb_publishable_5gpJBsMDJc_zU0msKHW3GQ_q4NK0115";

export const supabase = createClient(url, key);
