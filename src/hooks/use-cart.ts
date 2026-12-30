import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { addCartItem, fetchCart, mergeGuestCartIntoAccount, setCartQuantity, trackProductEvent } from "@/lib/cart.functions";
import { isSupabaseConfigured } from "@/lib/store-availability";
import type { ActionResult, Cart } from "@/lib/types";

export const CART_QUERY_KEY = ["cart"] as const;

// The CSRF token lives in memory only (and in an HttpOnly cookie the page cannot read).
let csrfToken: string | null = null;

export async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetchCart();
  csrfToken = response.csrfToken;
  return csrfToken;
}

export function forgetCsrfToken() {
  csrfToken = null;
}

async function loadCart(): Promise<Cart> {
  const response = await fetchCart();
  csrfToken = response.csrfToken;
  if (!response.result.ok) throw new Error(response.result.message);
  return response.result.data;
}

/** The visitor's bag (guest or signed-in). Loaded in the browser, where the cookies live. */
export function useCart() {
  return useQuery({
    queryKey: CART_QUERY_KEY,
    queryFn: loadCart,
    enabled: isSupabaseConfigured(),
    staleTime: 15_000,
  });
}

export function useCartActions() {
  const queryClient = useQueryClient();
  const add = useServerFn(addCartItem);
  const setQty = useServerFn(setCartQuantity);

  const settle = (result: ActionResult<Cart>, successMessage?: string) => {
    if (result.ok) {
      queryClient.setQueryData(CART_QUERY_KEY, result.data);
      if (successMessage) toast.success(successMessage);
    } else {
      if (result.code === "CSRF_FAILED") forgetCsrfToken();
      toast.error(result.message);
      void queryClient.invalidateQueries({ queryKey: CART_QUERY_KEY });
    }
  };
  const onError = () => {
    toast.error("We couldn’t reach the store. Please try again.");
  };

  const addItem = useMutation({
    mutationFn: async (input: { productId: string; quantity: number }) =>
      add({ data: { csrfToken: await getCsrfToken(), ...input } }),
    onSuccess: (result) => settle(result, "Added to your bag"),
    onError,
  });

  const updateQuantity = useMutation({
    mutationFn: async (input: { productId: string; quantity: number }) =>
      setQty({ data: { csrfToken: await getCsrfToken(), ...input } }),
    onSuccess: (result) => settle(result),
    onError,
  });

  return { addItem, updateQuantity };
}

/** Fire-and-forget browsing signal for recommendations; failures are irrelevant to the visitor. */
export function useTrackEvent() {
  const track = useServerFn(trackProductEvent);
  return (type: "product_view" | "search", productId: string | null, term: string | null = null) => {
    if (!isSupabaseConfigured()) return;
    void getCsrfToken()
      .then((token) => track({ data: { csrfToken: token, type, productId, term } }))
      .catch(() => undefined);
  };
}

export function useMergeGuestCart() {
  return useServerFn(mergeGuestCartIntoAccount);
}
