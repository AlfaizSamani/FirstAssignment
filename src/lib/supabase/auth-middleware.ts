import { createMiddleware } from "@tanstack/react-start";

import { getAccessToken } from "./client";

// Sends the signed-in customer's access token with every server-function call.
// The server never trusts it by itself: it is forwarded to Supabase, which verifies it.
export const attachSupabaseAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const token = await getAccessToken();
  return next(token ? { headers: { Authorization: `Bearer ${token}` } } : {});
});
