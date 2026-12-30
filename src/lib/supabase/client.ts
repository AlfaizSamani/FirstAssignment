import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getSupabaseConfig } from "./config";

export class StoreNotConfiguredError extends Error {
  constructor() {
    super("STORE_NOT_CONFIGURED");
    this.name = "StoreNotConfiguredError";
  }
}

let browserClient: SupabaseClient | undefined;

/**
 * The Supabase client for catalogue reads, auth and signed-in data.
 * Browser: one shared client that keeps the customer's session.
 * Server (SSR): a fresh, session-less client per call, for public reads only.
 */
export function getSupabase(): SupabaseClient {
  const config = getSupabaseConfig();
  if (!config) throw new StoreNotConfiguredError();

  if (typeof window === "undefined") {
    return createStatelessClient(config.url, config.publishableKey);
  }
  browserClient ??= createClient(config.url, config.publishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return browserClient;
}

/** A client that never stores a session; optionally acts as a signed-in customer via their JWT. */
export function createStatelessClient(url: string, publishableKey: string, accessToken?: string): SupabaseClient {
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        headers.set("apikey", publishableKey);
        if (accessToken) {
          headers.set("Authorization", `Bearer ${accessToken}`);
        } else if (publishableKey.startsWith("sb_") && headers.get("Authorization") === `Bearer ${publishableKey}`) {
          // Opaque sb_ keys are not JWTs: send them as apikey only.
          headers.delete("Authorization");
        }
        return fetch(input, { ...init, headers });
      },
    },
  });
}

/** Browser only: the signed-in customer's access token, if any. */
export async function getAccessToken(): Promise<string | null> {
  if (typeof window === "undefined" || !getSupabaseConfig()) return null;
  const { data } = await getSupabase().auth.getSession();
  return data.session?.access_token ?? null;
}
