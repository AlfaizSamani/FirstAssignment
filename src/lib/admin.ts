// Catalogue administration. Every call runs as the signed-in user; the database
// (RLS + has_role + constraints) decides whether it is allowed and whether the data is valid.
import type { PostgrestError } from "@supabase/supabase-js";

import { getSupabase } from "./supabase/client";
import { PRODUCT_IMAGE_BUCKET } from "./supabase/config";
import type { Category, Tag } from "./types";
import type { ProductFormValues } from "./validation";

export type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  description: string;
  category_id: string | null;
  price_paise: number;
  original_price_paise: number | null;
  inventory_quantity: number;
  image_path: string | null;
  is_active: boolean;
  purchase_count: number;
  updated_at: string;
  product_tags: { tag_id: string }[];
};

export type AuditEntry = {
  id: number;
  actor_id: string | null;
  action: string;
  table_name: string;
  row_pk: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
};

export const ADMIN_PAGE_SIZE = 20;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

export class AdminError extends Error {}

function explain(error: PostgrestError | { message: string; code?: string }): AdminError {
  const code = "code" in error ? error.code : undefined;
  if (code === "23505") return new AdminError("That name, slug or SKU is already in use.");
  if (code === "23514") return new AdminError("The database rejected one of the values. Check prices, stock and slug.");
  if (code === "23503") return new AdminError("This item is still used elsewhere and can’t be removed.");
  if (code === "42501" || /row-level security|permission denied|FORBIDDEN/i.test(error.message)) {
    return new AdminError("You don’t have permission to do that.");
  }
  console.error("[admin]", code ?? "", error.message);
  return new AdminError("That didn’t save. Please try again.");
}

function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function listAdminProducts(search: string, page: number): Promise<{ products: AdminProduct[]; total: number }> {
  const from = (Math.max(1, page) - 1) * ADMIN_PAGE_SIZE;
  let query = getSupabase()
    .from("products")
    .select(
      "id, name, slug, sku, description, category_id, price_paise, original_price_paise, inventory_quantity, image_path, is_active, purchase_count, updated_at, product_tags (tag_id)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, from + ADMIN_PAGE_SIZE - 1);
  const term = search.trim().slice(0, 100);
  if (term) query = query.ilike("name", likePattern(term));
  const { data, error, count } = await query;
  if (error) throw explain(error);
  return { products: (data ?? []) as AdminProduct[], total: count ?? 0 };
}

export async function saveProduct(
  id: string | null,
  values: ProductFormValues,
  imagePath: string | null,
  tagIds: string[],
): Promise<string> {
  const supabase = getSupabase();
  const row = { ...values, image_path: imagePath };
  const result = id
    ? await supabase.from("products").update(row).eq("id", id).select("id").single()
    : await supabase.from("products").insert(row).select("id").single();
  if (result.error) throw explain(result.error);
  const productId = (result.data as { id: string }).id;
  const tags = await supabase.rpc("admin_set_product_tags", { p_product_id: productId, p_tag_ids: tagIds });
  if (tags.error) throw explain(tags.error);
  return productId;
}

export async function setProductActive(id: string, isActive: boolean) {
  const { error } = await getSupabase().from("products").update({ is_active: isActive }).eq("id", id);
  if (error) throw explain(error);
}

export async function setProductInventory(id: string, quantity: number) {
  const { error } = await getSupabase().from("products").update({ inventory_quantity: quantity }).eq("id", id);
  if (error) throw explain(error);
}

/** Uploads to the admin-only bucket and returns the stored path. */
export async function uploadProductImage(file: File): Promise<string> {
  const extension = IMAGE_TYPES[file.type];
  if (!extension) throw new AdminError("Use a JPG, PNG, WebP or AVIF image.");
  if (file.size > MAX_IMAGE_BYTES) throw new AdminError("Images must be 5 MB or smaller.");
  const path = `products/${crypto.randomUUID()}.${extension}`;
  const { error } = await getSupabase()
    .storage.from(PRODUCT_IMAGE_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (error) throw explain({ message: error.message });
  return path;
}

export async function saveCategory(id: string | null, values: Omit<Category, "id">) {
  const supabase = getSupabase();
  const { error } = id
    ? await supabase.from("categories").update(values).eq("id", id)
    : await supabase.from("categories").insert(values);
  if (error) throw explain(error);
}

export async function deleteCategory(id: string) {
  const { error } = await getSupabase().from("categories").delete().eq("id", id);
  if (error) throw explain(error);
}

export async function saveTag(id: string | null, values: Omit<Tag, "id">) {
  const supabase = getSupabase();
  const { error } = id
    ? await supabase.from("tags").update(values).eq("id", id)
    : await supabase.from("tags").insert(values);
  if (error) throw explain(error);
}

export async function deleteTag(id: string) {
  const { error } = await getSupabase().from("tags").delete().eq("id", id);
  if (error) throw explain(error);
}

export async function listAuditLog(): Promise<AuditEntry[]> {
  const { data, error } = await getSupabase()
    .from("admin_audit_log")
    .select("id, actor_id, action, table_name, row_pk, old_data, new_data, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw explain(error);
  return (data ?? []) as AuditEntry[];
}
