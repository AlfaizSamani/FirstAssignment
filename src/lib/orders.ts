// A signed-in customer's own orders. Row Level Security returns only rows they own.
import { queryOptions } from "@tanstack/react-query";

import { getSupabase } from "./supabase/client";

export type OrderHistoryEntry = {
  id: string;
  order_number: string;
  order_status: string;
  payment_status: string;
  total_paise: number;
  created_at: string;
  order_items: {
    id: string;
    product_name_snapshot: string;
    sku_snapshot: string;
    unit_price_paise: number;
    quantity: number;
    line_total_paise: number;
  }[];
};

export const ORDERS_PAGE_SIZE = 10;

export async function listMyOrders(userId: string, page: number): Promise<{ orders: OrderHistoryEntry[]; total: number }> {
  const from = (Math.max(1, page) - 1) * ORDERS_PAGE_SIZE;
  const { data, error, count } = await getSupabase()
    .from("orders")
    .select(
      "id, order_number, order_status, payment_status, total_paise, created_at, order_items (id, product_name_snapshot, sku_snapshot, unit_price_paise, quantity, line_total_paise)",
      { count: "exact" },
    )
    // RLS already limits this to the caller; the filter keeps admins to their own history too.
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(from, from + ORDERS_PAGE_SIZE - 1);
  if (error) throw new Error("ORDERS_UNAVAILABLE", { cause: error });
  return { orders: (data ?? []) as OrderHistoryEntry[], total: count ?? 0 };
}

export const myOrdersQuery = (userId: string, page: number) =>
  queryOptions({ queryKey: ["orders", "mine", userId, page], queryFn: () => listMyOrders(userId, page) });
