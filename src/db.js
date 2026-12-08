import { createClient } from "@supabase/supabase-js";
export const db = createClient(
  import.meta.env.VITE_SUPABASE_URL || "http://x",
  import.meta.env.VITE_SUPABASE_ANON_KEY || "x",
);
