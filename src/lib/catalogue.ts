// Customer catalogue data access. Reads go through Row Level Security (active products only).
import { queryOptions } from "@tanstack/react-query";

import { getSupabase } from "./supabase/client";
import { getSupabaseConfig, PRODUCT_IMAGE_BUCKET } from "./supabase/config";
import type { Category, ProductDetail, ProductSearchResult, ProductSort, Tag } from "./types";
import { PRODUCT_SORTS } from "./validation";

export const PAGE_SIZE = 12;

export type CatalogueFilters = {
  q?: string;
  category?: string;
  tags?: string[];
  minPaise?: number;
  maxPaise?: number;
  sort?: ProductSort;
  page?: number;
};

export function normaliseSort(value: unknown): ProductSort {
  return PRODUCT_SORTS.find((s) => s === value) ?? "newest";
}

export async function searchProducts(filters: CatalogueFilters): Promise<ProductSearchResult> {
  const { data, error } = await getSupabase().rpc("search_products", {
    p_search: filters.q ?? null,
    p_category: filters.category ?? null,
    p_tags: filters.tags && filters.tags.length > 0 ? filters.tags : null,
    p_min_price_paise: filters.minPaise ?? null,
    p_max_price_paise: filters.maxPaise ?? null,
    p_sort: normaliseSort(filters.sort),
    p_page: filters.page ?? 1,
    p_page_size: PAGE_SIZE,
  });
  if (error) throw new Error("CATALOGUE_UNAVAILABLE", { cause: error });
  return data as ProductSearchResult;
}

export async function getProduct(slug: string): Promise<ProductDetail | null> {
  const { data, error } = await getSupabase().rpc("product_get", { p_slug: slug });
  if (error) throw new Error("CATALOGUE_UNAVAILABLE", { cause: error });
  return (data as ProductDetail | null) ?? null;
}

export async function listCategories(): Promise<Category[]> {
  const { data, error } = await getSupabase()
    .from("categories")
    .select("id, name, slug, description")
    .order("name")
    .limit(200);
  if (error) throw new Error("CATALOGUE_UNAVAILABLE", { cause: error });
  return (data ?? []) as Category[];
}

export async function listTags(): Promise<Tag[]> {
  const { data, error } = await getSupabase().from("tags").select("id, name, slug").order("name").limit(300);
  if (error) throw new Error("CATALOGUE_UNAVAILABLE", { cause: error });
  return (data ?? []) as Tag[];
}

export const productSearchQuery = (filters: CatalogueFilters) =>
  queryOptions({
    queryKey: ["products", "search", filters],
    queryFn: () => searchProducts(filters),
    staleTime: 30_000,
  });

export const productQuery = (slug: string) =>
  queryOptions({ queryKey: ["products", "detail", slug], queryFn: () => getProduct(slug), staleTime: 30_000 });

export const categoriesQuery = () =>
  queryOptions({ queryKey: ["categories"], queryFn: listCategories, staleTime: 5 * 60_000 });

export const tagsQuery = () => queryOptions({ queryKey: ["tags"], queryFn: listTags, staleTime: 5 * 60_000 });

/** Short-lived URL for a product image; RLS restricts signing to products/ paths. */
export async function productImageUrl(path: string | null): Promise<string | null> {
  if (!path || !getSupabaseConfig()) return null;
  const { data, error } = await getSupabase()
    .storage.from(PRODUCT_IMAGE_BUCKET)
    .createSignedUrl(path, 60 * 60);
  if (error) throw new Error("PRODUCT_IMAGE_UNAVAILABLE", { cause: error });
  return data.signedUrl;
}

export const productImageQuery = (path: string | null) =>
  queryOptions({
    queryKey: ["product-images", "signed-url", path],
    queryFn: () => productImageUrl(path),
    staleTime: 55 * 60_000,
  });
