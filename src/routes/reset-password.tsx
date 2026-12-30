import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Field, FormNotice } from "@/components/storefront/Field";
import { LoadingLine, QuietState } from "@/components/storefront/StoreStates";
import { useAuth } from "@/hooks/use-auth";
import { isSupabaseConfigured } from "@/lib/store-availability";
import { getSupabase } from "@/lib/supabase/client";
import { passwordSchema } from "@/lib/validation";

// Public page: the emailed recovery link lands here and signs the visitor in just long
// enough to choose a new password.
export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Choose a new password — First Assignment" },
      { name: "description", content: "Choose a new password for your First Assignment account." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Choose a new password — First Assignment" },
      { property: "og:description", content: "Choose a new password for your First Assignment account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const configured = isSupabaseConfigured();
  const { ready, user } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // The recovery link carries its token in the URL; give the session a moment to be set up.
  const [linkPending, setLinkPending] = useState(true);

  useEffect(() => {
    const fromLink = /type=recovery|access_token=|code=/.test(window.location.hash + window.location.search);
    if (!fromLink) {
      setLinkPending(false);
      return;
    }
    const timer = setTimeout(() => setLinkPending(false), 4000);
    return () => clearTimeout(timer);
  }, []);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const next: typeof errors = {};
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) next.password = parsed.error.issues[0]?.message ?? "Choose a stronger password";
    if (password !== confirm) next.confirm = "The passwords don’t match";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);
    setFailure(null);
    try {
      const { error } = await getSupabase().auth.updateUser({ password });
      if (error) {
        setFailure(error.code === "weak_password" ? "Please choose a stronger password." : "We couldn’t update your password. Request a new link and try again.");
        return;
      }
      setDone(true);
      setTimeout(() => void navigate({ to: "/", replace: true }), 1500);
    } catch {
      setFailure("We couldn’t reach the store. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const waiting = configured && (!ready || (!user && linkPending));

  return (
    <main className="inner-page quiet-page account-page">
      <div className="page-kicker"><span>YOUR SPACE / 02</span><span>NEW PASSWORD</span></div>
      {waiting && <LoadingLine label="Opening your reset link" />}
      {!waiting && (!configured || !user) && (
        <QuietState
          eyebrow="This link has run its course"
          title="Let’s send"
          emphasis="a fresh one."
          description="Password reset links work once and expire after a while. Request a new one from the account page."
        >
          <Link className="text-link" to="/auth">Go to account <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </QuietState>
      )}
      {!waiting && configured && user && (
        <section className="auth-layout" aria-labelledby="reset-title">
          <p className="eyebrow">For {user.email}</p>
          <h1 id="reset-title">A new<br /><em>password.</em></h1>
          {done && <FormNotice tone="success">Your password has been updated.</FormNotice>}
          {failure && <FormNotice tone="error">{failure}</FormNotice>}
          {!done && (
            <form className="auth-form" onSubmit={(e) => void onSubmit(e)} noValidate>
              <Field id="new-password" label="New password" type="password" autoComplete="new-password" maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 8 characters" />
              <Field id="confirm-password" label="Repeat new password" type="password" autoComplete="new-password" maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
              <button type="submit" className="button-primary" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
            </form>
          )}
        </section>
      )}
      <div className="quiet-foot"><Link to="/"><ArrowLeft size={14} aria-hidden="true" /> Back to First Assignment</Link><span>PRIVATE BY DESIGN</span></div>
    </main>
  );
}
