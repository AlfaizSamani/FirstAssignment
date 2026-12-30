// Public Supabase configuration. Only the project URL and the publishable (anon) key
// are ever read here — never a service-role or secret key.
export type SupabaseConfig = { url: string; publishableKey: string };

function serverEnv(name: string): string | undefined {
  if (typeof process === "undefined") return undefined;
  return process.env[name];
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = import.meta.env["VITE_SUPABASE_URL"] ?? serverEnv("SUPABASE_URL");
  const publishableKey =
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ??
    import.meta.env["VITE_SUPABASE_ANON_KEY"] ??
    serverEnv("SUPABASE_PUBLISHABLE_KEY");
  if (typeof url !== "string" || !url || typeof publishableKey !== "string" || !publishableKey) {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), publishableKey };
}

export const PRODUCT_IMAGE_BUCKET = "product-images";
