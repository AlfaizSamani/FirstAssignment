// Maps stable error codes raised by the database functions to customer-facing copy.
const MESSAGES: Record<string, string> = {
  STORE_NOT_CONFIGURED: "The store isn’t connected yet.",
  INVALID_QUANTITY: "That quantity isn’t available.",
  QUANTITY_LIMIT: "You’ve reached the limit for this item.",
  INSUFFICIENT_STOCK: "There isn’t enough stock for that quantity.",
  PRODUCT_UNAVAILABLE: "This item is no longer available.",
  CART_ITEM_NOT_FOUND: "That item is no longer in your bag.",
  CART_EMPTY: "Your bag is empty.",
  GUEST_SESSION_REQUIRED: "Your session has expired. Please add the item again.",
  AUTH_REQUIRED: "Please sign in to continue.",
  AUTH_EXPIRED: "Your sign-in has expired. Please sign in again.",
  CSRF_FAILED: "We couldn’t verify this request. Please refresh the page and try again.",
  INVALID_EMAIL: "Please enter a valid email address.",
  INVALID_NAME: "Please enter your full name.",
  INVALID_PHONE: "Please enter a valid phone number.",
  INVALID_ADDRESS: "Please complete the shipping address.",
  INVALID_POSTAL_CODE: "Please enter a valid 6-digit PIN code.",
  IDEMPOTENCY_KEY_CONFLICT: "This order couldn’t be placed. Please refresh and try again.",
  IDEMPOTENCY_KEY_REQUIRED: "This order couldn’t be placed. Please refresh and try again.",
  INVALID_INPUT: "Some details look wrong. Please check and try again.",
  UNKNOWN: "Something went wrong. Please try again.",
};

export function messageForCode(code: string, detail?: string | null): string {
  const base = MESSAGES[code] ?? MESSAGES["UNKNOWN"] ?? "Something went wrong.";
  if (detail && (code === "INSUFFICIENT_STOCK" || code === "PRODUCT_UNAVAILABLE" || code === "QUANTITY_LIMIT")) {
    return `${detail}: ${base.charAt(0).toLowerCase()}${base.slice(1)}`;
  }
  return base;
}

/** Extracts one of our codes from a Supabase/PostgREST error; anything else becomes UNKNOWN. */
export function codeFromDbError(error: { message?: string; code?: string } | null | undefined): string {
  const message = error?.message ?? "";
  if (/^[A-Z][A-Z_]+$/.test(message) && message in MESSAGES) return message;
  if (/jwt|token is expired|invalid claim/i.test(message) || error?.code === "PGRST301") return "AUTH_EXPIRED";
  return "UNKNOWN";
}
