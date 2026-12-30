// Response security headers, applied to every response in src/server.ts.
import { getSupabaseConfig } from "./supabase/config";

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function buildContentSecurityPolicy(): string {
  const supabase = origin(getSupabaseConfig()?.url);
  const recommendations = origin(import.meta.env["VITE_RECOMMENDATION_API_URL"] as string | undefined);
  const connect = ["'self'", supabase, supabase?.replace(/^http/, "ws"), recommendations].filter(Boolean).join(" ");
  const frameAncestors = process.env["CSP_FRAME_ANCESTORS"] ?? "'self' https://*.lovable.app https://*.lovable.dev https://lovable.dev";
  return [
    "default-src 'self'",
    // The framework inlines its hydration data as a script; no third-party script origins are allowed.
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob:${supabase ? ` ${supabase}` : ""}`,
    `connect-src ${connect}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors}`,
  ].join("; ");
}

/**
 * CSP_MODE: "enforce" (default) | "report-only" | "off".
 * Set report-only or off explicitly only while diagnosing a hosted
 * deployment, and restore enforcement before exposing it publicly.
 */
export function getCspMode(): "enforce" | "report-only" | "off" {
  const mode = (process.env["CSP_MODE"] ?? "enforce").toLowerCase();
  return mode === "report-only" || mode === "off" ? mode : "enforce";
}

export function applySecurityHeaders(response: Response): Response {
  let target = response;
  try {
    target.headers.set("X-Content-Type-Options", "nosniff");
  } catch {
    // immutable headers (e.g. a redirect): copy the response
    target = new Response(response.body, response);
    target.headers.set("X-Content-Type-Options", "nosniff");
  }
  target.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  target.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");

  const isHtml = (target.headers.get("content-type") ?? "").includes("text/html");
  const mode = getCspMode();
  if (isHtml && import.meta.env.PROD && mode !== "off") {
    target.headers.set(
      mode === "enforce" ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only",
      buildContentSecurityPolicy(),
    );
  }
  return target;
}
