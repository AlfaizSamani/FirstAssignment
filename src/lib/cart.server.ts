// Server-only cart logic. Cart ownership comes from the customer's JWT or the HttpOnly
// guest cookie — never from an id sent by the browser.
import { codeFromDbError, messageForCode } from "./errors";
import { clearGuestToken, getRequestStore, readGuestToken, writeGuestToken } from "./store-request.server";
import { EMPTY_CART, type ActionResult, type Cart, type MergeResult } from "./types";

function fail<T>(code: string, detail?: string | null): ActionResult<T> {
  return { ok: false, code, message: messageForCode(code, detail) };
}

function logDbError(scope: string, error: { message?: string; code?: string }) {
  // Server log only; customers get the mapped message.
  console.error(`[${scope}]`, error.code ?? "", error.message ?? "");
}

export async function loadCart(): Promise<ActionResult<Cart>> {
  const { supabase, hasBearer } = getRequestStore();
  const token = readGuestToken();
  if (!hasBearer && !token) return { ok: true, data: EMPTY_CART };
  const { data, error } = await supabase.rpc("cart_get", { p_guest_token: token });
  if (error) {
    logDbError("cart_get", error);
    return fail(codeFromDbError(error));
  }
  return { ok: true, data: (data as Cart | null) ?? EMPTY_CART };
}

/** Guest token for a write: reuse the cookie's session or have the database issue a new one. */
async function ensureGuestToken(): Promise<string | null> {
  const { supabase, hasBearer } = getRequestStore();
  if (hasBearer) return readGuestToken();
  const existing = readGuestToken();
  if (existing) return existing;
  const { data, error } = await supabase.rpc("guest_session_create");
  const session = data as { token: string; expires_at: string } | null;
  if (error || !session) {
    if (error) logDbError("guest_session_create", error);
    return null;
  }
  writeGuestToken(session.token, session.expires_at);
  return session.token;
}

export async function addItem(productId: string, quantity: number): Promise<ActionResult<Cart>> {
  const { supabase, hasBearer } = getRequestStore();
  let token = await ensureGuestToken();
  if (!hasBearer && !token) return fail("UNKNOWN");

  let { data, error } = await supabase.rpc("cart_add_item", {
    p_guest_token: token,
    p_product_id: productId,
    p_quantity: quantity,
  });
  // The cookie pointed at an expired session: start a fresh one once.
  if (error && !hasBearer && codeFromDbError(error) === "GUEST_SESSION_REQUIRED") {
    clearGuestToken();
    const created = await supabase.rpc("guest_session_create");
    const session = created.data as { token: string; expires_at: string } | null;
    if (session) {
      writeGuestToken(session.token, session.expires_at);
      token = session.token;
      ({ data, error } = await supabase.rpc("cart_add_item", {
        p_guest_token: token,
        p_product_id: productId,
        p_quantity: quantity,
      }));
    }
  }
  if (error) {
    logDbError("cart_add_item", error);
    return fail(codeFromDbError(error));
  }
  return { ok: true, data: data as Cart };
}

export async function setQuantity(productId: string, quantity: number): Promise<ActionResult<Cart>> {
  const { supabase } = getRequestStore();
  const { data, error } = await supabase.rpc("cart_set_quantity", {
    p_guest_token: readGuestToken(),
    p_product_id: productId,
    p_quantity: quantity,
  });
  if (error) {
    logDbError("cart_set_quantity", error);
    return fail(codeFromDbError(error));
  }
  return { ok: true, data: (data as Cart | null) ?? EMPTY_CART };
}

/** After sign-in: fold the guest cart into the customer's cart, then drop the guest cookie. */
export async function mergeGuestCart(): Promise<ActionResult<MergeResult>> {
  const { supabase, hasBearer } = getRequestStore();
  if (!hasBearer) return fail("AUTH_REQUIRED");
  const token = readGuestToken();
  const { data, error } = await supabase.rpc("cart_merge_guest", { p_guest_token: token });
  if (error) {
    logDbError("cart_merge_guest", error);
    return fail(codeFromDbError(error));
  }
  const result = data as MergeResult;
  // The session is consumed (merged) or dead (expired): the cookie has no further use.
  if (token && (result.merged || result.reason === "guest_session_expired" || result.reason === "no_guest_session")) {
    clearGuestToken();
  }
  return { ok: true, data: result };
}

export async function recordEvent(type: "product_view" | "search", productId: string | null, term: string | null) {
  const { supabase } = getRequestStore();
  const { error } = await supabase.rpc("log_product_event", {
    p_guest_token: readGuestToken(),
    p_product_id: productId,
    p_event_type: type,
    p_search_term: term,
  });
  if (error) logDbError("log_product_event", error);
}
