// Shared data shapes. Money is always integer paise.

export type ProductSort = "newest" | "price_asc" | "price_desc" | "popular";

export type ProductSummary = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  price_paise: number;
  original_price_paise: number | null;
  in_stock: boolean;
  image_path: string | null;
  category_name: string | null;
  category_slug: string | null;
};

export type ProductSearchResult = {
  total: number;
  page: number;
  page_size: number;
  sort: ProductSort;
  items: ProductSummary[];
};

export type TagRef = { name: string; slug: string };

export type ProductDetail = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  description: string;
  price_paise: number;
  original_price_paise: number | null;
  inventory_quantity: number;
  image_path: string | null;
  category_name: string | null;
  category_slug: string | null;
  tags: TagRef[];
};

export type Category = { id: string; name: string; slug: string; description: string };
export type Tag = { id: string; name: string; slug: string };

export type CartItem = {
  product_id: string;
  slug: string;
  name: string;
  sku: string;
  image_path: string | null;
  unit_price_paise: number;
  quantity: number;
  line_total_paise: number;
  inventory_quantity: number;
  issue: "unavailable" | "insufficient_stock" | null;
};

export type Cart = {
  items: CartItem[];
  subtotal_paise: number;
  item_count: number;
  max_quantity_per_item: number;
};

export const EMPTY_CART: Cart = { items: [], subtotal_paise: 0, item_count: 0, max_quantity_per_item: 10 };

export type MergeNote = { product_id: string; name: string; reason: string; requested?: number; final?: number };

export type MergeResult = {
  merged: boolean;
  reason?: string;
  adjusted: MergeNote[];
  skipped: MergeNote[];
  cart: Cart;
};

export type ShippingAddress = {
  full_name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
};

export type OrderItem = {
  product_id: string | null;
  name: string;
  sku: string;
  unit_price_paise: number;
  quantity: number;
  line_total_paise: number;
};

export type Order = {
  id: string;
  order_number: string;
  order_status: string;
  payment_status: string;
  subtotal_paise: number;
  total_paise: number;
  currency: string;
  shipping_address: ShippingAddress;
  created_at: string;
  items: OrderItem[];
};

export type RecommendationReason = { rule: string; points: number; detail: string };

export type Recommendation = {
  id: string;
  slug: string;
  name: string;
  price_paise: number;
  original_price_paise: number | null;
  image_path: string | null;
  category_name: string | null;
  score: number;
  is_fallback: boolean;
  reasons: RecommendationReason[];
};

/** Result of a store action that can fail for an expected reason (out of stock, etc.). */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };
