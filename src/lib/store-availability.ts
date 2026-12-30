import { getSupabaseConfig } from "./supabase/config";

export function isSupabaseConfigured() {
  return getSupabaseConfig() !== null;
}
