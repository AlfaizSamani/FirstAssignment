// Server-only checkout logic. Only contact details, an address and an idempotency key
// are forwarded: the database prices the order from the caller's own cart.
import { codeFromDbError, messageForCode } from "./errors";
import { getRequestStore, readGuestToken } from "./store-request.server";
import type { ActionResult, Order } from "./types";
import type { CheckoutForm } from "./validation";

export async function placeOrder(idempotencyKey: string, form: CheckoutForm): Promise<ActionResult<Order>> {
  const { supabase } = getRequestStore();
  const { data, error } = await supabase.rpc("checkout_place_order", {
    p_guest_token: readGuestToken(),
    p_idempotency_key: idempotencyKey,
    p_contact: { email: form.email, full_name: form.full_name, phone: form.phone },
    p_shipping_address: {
      line1: form.line1,
      line2: form.line2,
      city: form.city,
      state: form.state,
      postal_code: form.postal_code,
    },
  });
  if (error) {
    console.error("[checkout_place_order]", error.code ?? "", error.message);
    const code = codeFromDbError(error);
    return { ok: false, code, message: messageForCode(code, error.details) };
  }
  return { ok: true, data: data as Order };
}

/** Returns the order only when it belongs to this customer or this guest browser session. */
export async function loadOrder(orderNumber: string): Promise<Order | null> {
  const { supabase } = getRequestStore();
  const { data, error } = await supabase.rpc("order_get", {
    p_guest_token: readGuestToken(),
    p_order_number: orderNumber,
  });
  if (error) {
    console.error("[order_get]", error.code ?? "", error.message);
    return null;
  }
  return (data as Order | null) ?? null;
}
