import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, KeyRound } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Field, FormNotice } from "@/components/storefront/Field";
import { BackendNotice } from "@/components/storefront/StoreShell";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { useAuth } from "@/hooks/use-auth";
import { recordFailure, recordSuccess, remainingDelayMs } from "@/lib/login-throttle";
import { isSupabaseConfigured } from "@/lib/store-availability";
import { getSupabase } from "@/lib/supabase/client";
import { emailSchema, passwordSchema } from "@/lib/validation";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => {
    const r = s["redirect"];
    // same-origin paths only
    return typeof r === "string" && r.startsWith("/") && !r.startsWith("//") && !r.includes("\\") && r.length <= 300 ? { redirect: r } : {};
  },
  head: () => ({
    meta: [
      { title: "Your account — First Assignment" },
      { name: "description", content: "Sign in or create your First Assignment account." },
      { property: "og:title", content: "Your account — First Assignment" },
      { property: "og:description", content: "Your First Assignment account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

type Mode = "signin" | "signup" | "forgot";

// The same message whether the email is unknown or the password is wrong.
const GENERIC_SIGN_IN_ERROR = "That email and password don’t match. Please try again.";

function AuthPage() {
  const configured = isSupabaseConfigured();
  const { ready, user, signOut } = useAuth();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; fullName?: string }>({});
  const [notice, setNotice] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [justSignedIn, setJustSignedIn] = useState(false);

  // Count down the short wait after repeated failed attempts.
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(Math.ceil(remainingDelayMs() / 1000)), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  useEffect(() => {
    if (justSignedIn && user) void navigate({ to: search.redirect ?? "/", replace: true });
  }, [justSignedIn, user, navigate, search.redirect]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    setNotice(null);
    setPassword("");
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setNotice(null);

    const parsedEmail = emailSchema.safeParse(email);
    const nextErrors: typeof errors = {};
    if (!parsedEmail.success) nextErrors.email = "Enter a valid email address";
    if (mode === "signup") {
      const parsedPassword = passwordSchema.safeParse(password);
      if (!parsedPassword.success) nextErrors.password = parsedPassword.error.issues[0]?.message ?? "Choose a stronger password";
      if (!fullName.trim() || fullName.trim().length > 120) nextErrors.fullName = "Enter your name";
    } else if (mode === "signin" && !password) {
      nextErrors.password = "Enter your password";
    }
    setErrors(nextErrors);
    if (!parsedEmail.success || Object.keys(nextErrors).length > 0) return;

    const supabase = getSupabase();
    setBusy(true);
    try {
      if (mode === "signin") {
        const remaining = remainingDelayMs();
        if (remaining > 0) {
          setWait(Math.ceil(remaining / 1000));
          return;
        }
        const { error } = await supabase.auth.signInWithPassword({ email: parsedEmail.data, password });
        if (error) {
          recordFailure();
          setWait(Math.ceil(remainingDelayMs() / 1000));
          setNotice({
            tone: "error",
            text: error.status === 429 ? "Too many attempts. Please wait a little and try again." : GENERIC_SIGN_IN_ERROR,
          });
          return;
        }
        recordSuccess();
        setJustSignedIn(true);
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: parsedEmail.data,
          password,
          options: { emailRedirectTo: window.location.origin, data: { full_name: fullName.trim() } },
        });
        if (error) {
          setNotice({
            tone: "error",
            text:
              error.status === 429 ? "Too many attempts. Please wait a little and try again."
              : error.code === "weak_password" ? "Please choose a stronger password."
              : "We couldn’t create that account. Please check the details and try again.",
          });
          return;
        }
        if (data.session) {
          setJustSignedIn(true);
        } else {
          setPassword("");
          setNotice({ tone: "success", text: "Almost there. If that email can be registered, a confirmation link is on its way. Open it to finish." });
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(parsedEmail.data, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        setNotice(
          error?.status === 429
            ? { tone: "error", text: "Too many requests. Please wait a little and try again." }
            : { tone: "success", text: "If an account exists for that email, a reset link is on its way." },
        );
      }
    } catch {
      setNotice({ tone: "error", text: "We couldn’t reach the store. Please try again." });
    } finally {
      setBusy(false);
    }
  };

  if (!configured) {
    return (
      <main className="inner-page quiet-page account-page">
        <div className="page-kicker"><span>YOUR SPACE / 02</span><span>ACCOUNT</span></div>
        <section className="quiet-empty" aria-labelledby="account-title">
          <div className="quiet-icon"><KeyRound size={23} strokeWidth={1.25} aria-hidden="true" /></div>
          <p className="eyebrow">A place for your orders and details</p>
          <h1 id="account-title">Your account,<br /><em>in good time.</em></h1>
          <p className="quiet-description">Account access is being prepared with secure sign-in. Your password and personal details won’t be stored in this app.</p>
          <BackendNotice compact />
          <Link className="text-link" to="/shop">Shop products <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </section>
        <div className="quiet-foot"><Link to="/"><ArrowLeft size={14} aria-hidden="true" /> Back to First Assignment</Link><span>PRIVATE BY DESIGN</span></div>
      </main>
    );
  }

  const title = mode === "signin" ? ["Welcome", "back."] : mode === "signup" ? ["Make it", "yours."] : ["A fresh", "start."];

  return (
    <main className="inner-page quiet-page account-page">
      <div className="page-kicker"><span>YOUR SPACE / 02</span><span>ACCOUNT</span></div>
      {!ready && <LoadingLine label="Checking your sign-in" />}
      {ready && user && !justSignedIn && (
        <section className="quiet-empty" aria-labelledby="account-title">
          <div className="quiet-icon"><KeyRound size={23} strokeWidth={1.25} aria-hidden="true" /></div>
          <p className="eyebrow">Signed in</p>
          <h1 id="account-title">Good to<br /><em>see you.</em></h1>
          <p className="quiet-description">You’re signed in as {user.email}.</p>
          <Link className="button-primary" to="/account/orders">Your orders <ArrowUpRight size={16} aria-hidden="true" /></Link>
          <button type="button" className="link-button" style={{ marginTop: 18 }} onClick={() => void signOut()}>Sign out</button>
        </section>
      )}
      {ready && (!user || justSignedIn) && (
        <section className="auth-layout" aria-labelledby="account-title">
          <p className="eyebrow">A place for your orders and details</p>
          <h1 id="account-title">{title[0]}<br /><em>{title[1]}</em></h1>
          <div className="segmented" role="tablist" aria-label="Account options">
            <button type="button" role="tab" aria-selected={mode === "signin"} onClick={() => switchMode("signin")}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => switchMode("signup")}>Create account</button>
            <button type="button" role="tab" aria-selected={mode === "forgot"} onClick={() => switchMode("forgot")}>Forgot password</button>
          </div>
          {notice && <FormNotice tone={notice.tone}>{notice.text}</FormNotice>}
          <form className="auth-form" onSubmit={(e) => void onSubmit(e)} noValidate>
            {mode === "signup" && (
              <Field id="auth-name" label="Your name" autoComplete="name" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.fullName} />
            )}
            <Field id="auth-email" label="Email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
            {mode !== "forgot" && (
              <Field
                id="auth-password"
                label="Password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={errors.password}
                {...(mode === "signup" ? { hint: "At least 8 characters" } : {})}
              />
            )}
            <button type="submit" className="button-primary" disabled={busy || wait > 0}>
              {wait > 0 ? `Please wait ${wait}s`
                : busy ? "One moment…"
                : mode === "signin" ? "Sign in"
                : mode === "signup" ? "Create account"
                : "Send reset link"}
            </button>
          </form>
          <p className="auth-foot">
            {mode === "signin" && "Anything in your bag comes with you when you sign in."}
            {mode === "signup" && "We’ll email you a link to confirm your address."}
            {mode === "forgot" && "We’ll email a link to choose a new password."}
          </p>
        </section>
      )}
      <div className="quiet-foot"><Link to="/"><ArrowLeft size={14} aria-hidden="true" /> Back to First Assignment</Link><span>PRIVATE BY DESIGN</span></div>
    </main>
  );
}
