import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { loadOrder, placeOrder } from "./checkout.server";
import { messageForCode } from "./errors";
import { isCsrfValid } from "./store-request.server";
import type { ActionResult, Order } from "./types";
import { checkoutSchema } from "./validation";

// Note what is NOT accepted here: product ids, quantities, prices or totals.
export const submitOrder = createServerFn({ method: "POST" })
  .inputValidator((d) =>
    z
      .object({
        csrfToken: z.string().regex(/^[0-9a-f]{64}$/),
        idempotencyKey: z.guid(),
        form: checkoutSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<ActionResult<Order>> => {
    if (!isCsrfValid(data.csrfToken)) {
      return { ok: false, code: "CSRF_FAILED", message: messageForCode("CSRF_FAILED") };
    }
    return placeOrder(data.idempotencyKey, data.form);
  });

export const fetchOrder = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ orderNumber: z.string().regex(/^FA-[0-9]{6}-[0-9A-F]{8}$/) }).parse(d))
  .handler(async ({ data }): Promise<Order | null> => loadOrder(data.orderNumber));
