import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Field, FormNotice } from "@/components/storefront/Field";
import { BackendNotice } from "@/components/storefront/StoreShell";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { useAuth } from "@/hooks/use-auth";
import { CART_QUERY_KEY, forgetCsrfToken, getCsrfToken, useCart } from "@/hooks/use-cart";
import { submitOrder } from "@/lib/checkout.functions";
import { formatPaise } from "@/lib/money";
import { isSupabaseConfigured } from "@/lib/store-availability";
import { EMPTY_CART } from "@/lib/types";
import { checkoutSchema, type CheckoutForm } from "@/lib/validation";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout — First Assignment" },
      { name: "description", content: "Complete your First Assignment order." },
      { property: "og:title", content: "Checkout — First Assignment" },
      { property: "og:description", content: "Complete your considered purchase." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CheckoutPage,
});

const EMPTY_FORM: CheckoutForm = { email: "", full_name: "", phone: "", line1: "", line2: "", city: "", state: "", postal_code: "" };

function CheckoutQuiet({ configured }: { configured: boolean }) {
  return (
    <>
      <section className="quiet-empty" aria-labelledby="checkout-title">
        <p className="eyebrow">Almost somewhere</p>
        <h1 id="checkout-title">Nothing to<br /><em>check out yet.</em></h1>
        <p className="quiet-description">
          {configured ? "Your bag is empty. Find something you like and come back when you’re ready." : "Checkout will open once the catalogue and secure shopping are connected. No payment details are collected here."}
        </p>
        {!configured && <BackendNotice compact />}
        <Link className="button-primary" to="/shop">Explore the edit <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
      <div className="quiet-foot"><Link to="/cart"><ArrowLeft size={14} aria-hidden="true" /> Back to your bag</Link><span>NO CARD DETAILS STORED</span></div>
    </>
  );
}

function CheckoutPage() {
  const configured = isSupabaseConfigured();
  const cart = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const placeOrder = useServerFn(submitOrder);
  // One key per checkout attempt: a double click or a retry can never create a second order.
  const idempotencyKey = useRef<string | null>(null);
  const [form, setForm] = useState<CheckoutForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<keyof CheckoutForm, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    const email = user?.email;
    if (email) setForm((current) => (current.email ? current : { ...current, email }));
  }, [user?.email]);

  const order = useMutation({
    mutationFn: async (values: CheckoutForm) => {
      idempotencyKey.current ??= crypto.randomUUID();
      return placeOrder({ data: { csrfToken: await getCsrfToken(), idempotencyKey: idempotencyKey.current, form: values } });
    },
    onSuccess: (result) => {
      if (!result.ok) {
        if (result.code === "CSRF_FAILED") forgetCsrfToken();
        setFailure(result.message);
        void queryClient.invalidateQueries({ queryKey: CART_QUERY_KEY });
        return;
      }
      queryClient.setQueryData(CART_QUERY_KEY, { ...EMPTY_CART, max_quantity_per_item: cart.data?.max_quantity_per_item ?? 10 });
      queryClient.setQueryData(["order", result.data.order_number], result.data);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void navigate({ to: "/order/$orderNumber", params: { orderNumber: result.data.order_number } });
    },
    onError: () => setFailure("We couldn’t reach the store, so your order was not placed. Please try again."),
  });

  const set = (key: keyof CheckoutForm) => (event: { target: { value: string } }) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    // a field's message goes away as soon as the customer edits it
    setErrors((current) => {
      if (!current[key]) return current;
      const { [key]: _cleared, ...rest } = current;
      return rest;
    });
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (order.isPending) return;
    setFailure(null);
    const parsed = checkoutSchema.safeParse(form);
    if (!parsed.success) {
      const next: Partial<Record<keyof CheckoutForm, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof CheckoutForm | undefined;
        if (key && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    order.mutate(parsed.data);
  };

  const items = cart.data?.items ?? [];
  const blocked = items.some((item) => item.issue !== null);
  const showForm = configured && cart.isSuccess && items.length > 0;

  return (
    <main className={`inner-page checkout-page${showForm ? "" : " quiet-page"}`}>
      <div className="page-kicker"><span>THE FINAL STEP / 01</span><span>CHECKOUT</span></div>
      {configured && cart.isPending && <LoadingLine label="Preparing checkout" />}
      {configured && cart.isError && (
        <section className="results-empty">
          <p className="eyebrow">A small interruption</p>
          <p>We couldn’t load your bag. Please try again.</p>
          <button type="button" className="button-primary" onClick={() => void cart.refetch()}>Try again</button>
        </section>
      )}
      {(!configured || (cart.isSuccess && items.length === 0)) && !order.isPending && !order.isSuccess && <CheckoutQuiet configured={configured} />}
      {showForm && (
        <form className="flow-layout" onSubmit={onSubmit} noValidate>
          <div>
            <h1 className="flow-title">The <em>details.</em></h1>
            <FormNotice>
              <strong>This is a demonstration checkout.</strong>
              No payment is taken and no card details are asked for or stored. Placing the order records a simulated payment.
            </FormNotice>
            {!user && (
              <p className="auth-foot" style={{ margin: "0 0 22px" }}>
                Checking out as a guest. <Link to="/auth" search={{ redirect: "/checkout" }} style={{ textDecoration: "underline" }}>Sign in</Link> to keep this order in your history.
              </p>
            )}
            <fieldset className="form-section">
              <legend>01 / Contact</legend>
              <div className="form-grid">
                <Field id="co-email" className="field-wide" label="Email" type="email" autoComplete="email" maxLength={254} value={form.email} onChange={set("email")} error={errors.email} />
                <Field id="co-name" label="Full name" autoComplete="name" maxLength={120} value={form.full_name} onChange={set("full_name")} error={errors.full_name} />
                <Field id="co-phone" label="Phone" type="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={set("phone")} error={errors.phone} />
              </div>
            </fieldset>
            <fieldset className="form-section">
              <legend>02 / Shipping address</legend>
              <div className="form-grid">
                <Field id="co-line1" label="Address" autoComplete="address-line1" maxLength={200} value={form.line1} onChange={set("line1")} error={errors.line1} />
                <Field id="co-line2" label="Apartment, landmark (optional)" autoComplete="address-line2" maxLength={200} value={form.line2} onChange={set("line2")} error={errors.line2} />
                <Field id="co-city" label="City" autoComplete="address-level2" maxLength={100} value={form.city} onChange={set("city")} error={errors.city} />
                <Field id="co-state" label="State" autoComplete="address-level1" maxLength={100} value={form.state} onChange={set("state")} error={errors.state} />
                <Field id="co-pin" label="PIN code" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={form.postal_code} onChange={set("postal_code")} error={errors.postal_code} hint="Delivery within India" />
              </div>
            </fieldset>
          </div>
          <aside className="summary-panel" aria-label="Order summary">
            <p className="eyebrow">Your order</p>
            <ul className="summary-items">
              {items.map((item) => (
                <li key={item.product_id}><span>{item.quantity} × {item.name}</span><span>{formatPaise(item.line_total_paise)}</span></li>
              ))}
            </ul>
            <dl className="summary-rows">
              <div><dt>Subtotal</dt><dd>{formatPaise(cart.data.subtotal_paise)}</dd></div>
              <div><dt>Delivery</dt><dd>Included</dd></div>
              <div className="summary-total"><dt>Total</dt><dd>{formatPaise(cart.data.subtotal_paise)}</dd></div>
            </dl>
            {failure && <FormNotice tone="error">{failure}</FormNotice>}
            {blocked && <FormNotice tone="error">Some items are no longer available in that quantity. <Link to="/cart" style={{ textDecoration: "underline" }}>Review your bag</Link>.</FormNotice>}
            <button type="submit" className="button-primary button-block" disabled={order.isPending || blocked}>
              {order.isPending ? "Placing your order…" : "Place order — no payment taken"}
            </button>
            <p className="summary-note">The final price is calculated by the store when you place the order.</p>
          </aside>
        </form>
      )}
      {showForm && <div className="quiet-foot"><Link to="/cart"><ArrowLeft size={14} aria-hidden="true" /> Back to your bag</Link><span>NO CARD DETAILS STORED</span></div>}
    </main>
  );
}
