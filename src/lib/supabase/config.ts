// Public Supabase configuration. Only the project URL and the publishable (anon) key
// are ever read here — never a service-role or secret key.
export type SupabaseConfig = { url: string; publishableKey: string };

export function getSupabaseConfig(): SupabaseConfig | null {
  const url = import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  if (typeof url !== "string" || !url || typeof publishableKey !== "string" || !publishableKey) {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), publishableKey };
}

export const PRODUCT_IMAGE_BUCKET = "product-images";
