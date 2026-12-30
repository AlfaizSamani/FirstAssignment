import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { addItem, loadCart, mergeGuestCart, recordEvent, setQuantity } from "./cart.server";
import { messageForCode } from "./errors";
import { isCsrfValid, issueCsrfToken } from "./store-request.server";
import type { ActionResult, Cart, MergeResult } from "./types";

const csrfToken = z.string().regex(/^[0-9a-f]{64}$/);
const productId = z.guid();

function csrfFailure<T>(): ActionResult<T> {
  return { ok: false, code: "CSRF_FAILED", message: messageForCode("CSRF_FAILED") };
}

/** Current cart for this visitor, plus the CSRF token to send with writes. */
export const fetchCart = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ csrfToken: string; result: ActionResult<Cart> }> => {
    return { csrfToken: issueCsrfToken(), result: await loadCart() };
  },
);

export const addCartItem = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ csrfToken, productId, quantity: z.number().int().min(1).max(99) }).parse(d),
  )
  .handler(async ({ data }): Promise<ActionResult<Cart>> => {
    if (!isCsrfValid(data.csrfToken)) return csrfFailure();
    return addItem(data.productId, data.quantity);
  });

/** Sets an absolute quantity; 0 removes the line. */
export const setCartQuantity = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z.object({ csrfToken, productId, quantity: z.number().int().min(0).max(99) }).parse(d),
  )
  .handler(async ({ data }): Promise<ActionResult<Cart>> => {
    if (!isCsrfValid(data.csrfToken)) return csrfFailure();
    return setQuantity(data.productId, data.quantity);
  });

export const mergeGuestCartIntoAccount = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ csrfToken }).parse(d))
  .handler(async ({ data }): Promise<ActionResult<MergeResult>> => {
    if (!isCsrfValid(data.csrfToken)) return csrfFailure();
    return mergeGuestCart();
  });

export const trackProductEvent = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        csrfToken,
        type: z.enum(["product_view", "search"]),
        productId: productId.nullable(),
        term: z.string().max(100).nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ ok: boolean }> => {
    if (!isCsrfValid(data.csrfToken)) return { ok: false };
    await recordEvent(data.type, data.productId, data.term);
    return { ok: true };
  });
