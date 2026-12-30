// Server-only helpers shared by the cart and checkout server functions:
// the guest-session cookie, the CSRF token cookie and the per-request Supabase client.
import { deleteCookie, getCookie, getRequestHeader, getRequestHost, setCookie } from "@tanstack/react-start/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createStatelessClient, StoreNotConfiguredError } from "./supabase/client";
import { getSupabaseConfig } from "./supabase/config";

const GUEST_COOKIE = "fa_guest";
const CSRF_COOKIE = "fa_csrf";
const DAY = 60 * 60 * 24;

type SameSite = "lax" | "strict" | "none";

/**
 * Cookie attributes. Always Secure + HttpOnly. SameSite defaults to Lax; set
 * GUEST_COOKIE_SAMESITE to override. The Lovable preview shows the app inside a frame,
 * where browsers drop Lax cookies, so preview hosts use None + Partitioned (requests are
 * still protected by the Origin check and the CSRF token).
 */
function cookieAttributes(maxAge: number) {
  const configured = process.env["GUEST_COOKIE_SAMESITE"]?.toLowerCase();
  let sameSite: SameSite = "lax";
  if (configured === "lax" || configured === "strict" || configured === "none") {
    sameSite = configured;
  } else if (/(^|\.)lovable(project)?\.(app|com|dev)$/i.test(getRequestHost().split(":")[0] ?? "")) {
    sameSite = "none";
  }
  return {
    httpOnly: true,
    secure: true,
    path: "/",
    maxAge,
    sameSite,
    ...(sameSite === "none" ? { partitioned: true } : {}),
  } as const;
}

export function readGuestToken(): string | null {
  const value = getCookie(GUEST_COOKIE);
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}

export function writeGuestToken(token: string, expiresAt: string) {
  const seconds = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
  setCookie(GUEST_COOKIE, token, cookieAttributes(Math.max(60, Math.min(seconds, 365 * DAY))));
}

export function clearGuestToken() {
  const { maxAge: _maxAge, ...attributes } = cookieAttributes(0);
  deleteCookie(GUEST_COOKIE, attributes);
}

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Returns the CSRF token for this browser, issuing one (HttpOnly cookie) if needed. */
export function issueCsrfToken(): string {
  const existing = getCookie(CSRF_COOKIE);
  if (existing && /^[0-9a-f]{64}$/.test(existing)) return existing;
  const token = randomHex(32);
  setCookie(CSRF_COOKIE, token, cookieAttributes(30 * DAY));
  return token;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * CSRF defence for cookie-authenticated writes, on top of the framework's same-origin
 * (Sec-Fetch-Site / Origin) middleware: the token sent in the request body must match the
 * HttpOnly cookie. Another site can neither read the token nor set the cookie.
 */
export function isCsrfValid(submitted: string): boolean {
  const expected = getCookie(CSRF_COOKIE);
  if (!expected || !/^[0-9a-f]{64}$/.test(expected)) return false;
  const origin = getRequestHeader("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== getRequestHost()) return false;
    } catch {
      return false;
    }
  }
  return timingSafeEqual(submitted, expected);
}

export type RequestStore = {
  supabase: SupabaseClient;
  /** True when the request carries a customer's access token (verified by Supabase, not here). */
  hasBearer: boolean;
};

/** Supabase client for this request: the publishable key, plus the customer's JWT when present. */
export function getRequestStore(): RequestStore {
  const config = getSupabaseConfig();
  if (!config) throw new StoreNotConfiguredError();
  const header = getRequestHeader("authorization") ?? "";
  const match = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(header);
  const accessToken = match?.[1];
  return {
    supabase: createStatelessClient(config.url, config.publishableKey, accessToken),
    hasBearer: Boolean(accessToken),
  };
}
