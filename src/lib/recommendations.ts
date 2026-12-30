// Recommendation API boundary.
//
// The ranking itself lives in ONE place: today the `get_recommendations` database function.
// To move it to the Python FastAPI service after export, set VITE_RECOMMENDATION_API_URL;
// this module then calls  GET {url}/recommendations?product_id=<uuid>&limit=<n>  and expects
// the same JSON array of `Recommendation` objects. No component needs to change.
import { queryOptions } from "@tanstack/react-query";

import { getSupabase } from "./supabase/client";
import type { Recommendation } from "./types";

export interface RecommendationProvider {
  forProduct(productId: string, limit: number): Promise<Recommendation[]>;
}

const supabaseProvider: RecommendationProvider = {
  async forProduct(productId, limit) {
    const { data, error } = await getSupabase().rpc("get_recommendations", {
      p_product_id: productId,
      p_limit: limit,
    });
    if (error) throw new Error("RECOMMENDATIONS_UNAVAILABLE", { cause: error });
    return (data ?? []) as Recommendation[];
  },
};

function httpProvider(baseUrl: string): RecommendationProvider {
  return {
    async forProduct(productId, limit) {
      const url = new URL("recommendations", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
      url.searchParams.set("product_id", productId);
      url.searchParams.set("limit", String(limit));
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("RECOMMENDATIONS_UNAVAILABLE");
      const body: unknown = await response.json();
      return Array.isArray(body) ? (body as Recommendation[]) : [];
    },
  };
}

export function getRecommendationProvider(): RecommendationProvider {
  const apiUrl = import.meta.env["VITE_RECOMMENDATION_API_URL"];
  return typeof apiUrl === "string" && apiUrl ? httpProvider(apiUrl) : supabaseProvider;
}

export const recommendationsQuery = (productId: string, limit = 4) =>
  queryOptions({
    queryKey: ["recommendations", productId, limit],
    queryFn: () => getRecommendationProvider().forProduct(productId, limit),
    staleTime: 60_000,
  });
