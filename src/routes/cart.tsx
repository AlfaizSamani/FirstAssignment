import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ShoppingBag } from "lucide-react";

import { ProductImage } from "@/components/storefront/ProductCard";
import { QuantityStepper } from "@/components/storefront/QuantityStepper";
import { BackendNotice } from "@/components/storefront/StoreShell";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { FormNotice } from "@/components/storefront/Field";
import { useCart, useCartActions } from "@/hooks/use-cart";
import { formatPaise } from "@/lib/money";
import { isSupabaseConfigured } from "@/lib/store-availability";

export const Route = createFileRoute("/cart")({
  head: () => ({
    meta: [
      { title: "Your bag — First Assignment" },
      { name: "description", content: "Review the products in your First Assignment bag." },
      { property: "og:title", content: "Your bag — First Assignment" },
      { property: "og:description", content: "Your considered collection starts here." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CartPage,
});

function EmptyBag() {
  return (
    <>
      <section className="quiet-empty" aria-labelledby="bag-title">
        <div className="quiet-icon"><ShoppingBag size={24} strokeWidth={1.2} aria-hidden="true" /></div>
        <p className="eyebrow">A very good place to start</p>
        <h1 id="bag-title">Your bag is<br /><em>still a thought.</em></h1>
        <p className="quiet-description">There’s nothing here just yet. When you find the right thing, we’ll keep it safe here for you.</p>
        {!isSupabaseConfigured() && <BackendNotice compact />}
        <Link className="button-primary" to="/shop">Shop products <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
      <div className="quiet-foot"><Link to="/shop"><ArrowLeft size={14} aria-hidden="true" /> Continue exploring</Link><span>NO RUSH. GOOD THINGS TAKE TIME.</span></div>
    </>
  );
}

function CartPage() {
  const cart = useCart();
  const { updateQuantity } = useCartActions();
  const configured = isSupabaseConfigured();
  const items = cart.data?.items ?? [];
  const hasIssues = items.some((item) => item.issue !== null);

  return (
    <main className={`inner-page${items.length === 0 ? " quiet-page" : ""}`}>
      <div className="page-kicker"><span>YOUR SPACE / 01</span><span>BAG</span></div>
      {configured && cart.isPending && <LoadingLine label="Opening your bag" />}
      {configured && cart.isError && (
        <section className="results-empty" aria-labelledby="bag-error">
          <p className="eyebrow">A small interruption</p>
          <h2 id="bag-error">We couldn’t open<br /><em>your bag.</em></h2>
          <p>Nothing has been lost. Please try again.</p>
          <button type="button" className="button-primary" onClick={() => void cart.refetch()}>Try again</button>
        </section>
      )}
      {(!configured || (cart.isSuccess && items.length === 0)) && <EmptyBag />}
      {cart.isSuccess && items.length > 0 && (
        <div className="flow-layout">
          <section aria-labelledby="bag-heading">
            <h1 className="flow-title" id="bag-heading">Your <em>bag.</em></h1>
            <ul className="bag-lines">
              {items.map((item) => (
                <li className="bag-line" key={item.product_id}>
                  <Link to="/product/$slug" params={{ slug: item.slug }} aria-hidden="true" tabIndex={-1}>
                    <ProductImage path={item.image_path} alt="" />
                  </Link>
                  <div>
                    <h2><Link to="/product/$slug" params={{ slug: item.slug }}>{item.name}</Link></h2>
                    <p className="bag-line-meta">{formatPaise(item.unit_price_paise)} each</p>
                    {item.issue === "unavailable" && <p className="bag-line-issue">No longer available. Please remove it to continue.</p>}
                    {item.issue === "insufficient_stock" && (
                      <p className="bag-line-issue">
                        {item.inventory_quantity > 0 ? `Only ${item.inventory_quantity} left. Please reduce the quantity.` : "Sold out. Please remove it to continue."}
                      </p>
                    )}
                    <div className="bag-line-actions">
                      {item.issue !== "unavailable" && item.inventory_quantity > 0 && (
                        <QuantityStepper
                          label={`Quantity of ${item.name}`}
                          value={item.quantity}
                          max={Math.min(item.inventory_quantity, cart.data.max_quantity_per_item)}
                          disabled={updateQuantity.isPending}
                          onChange={(next) => updateQuantity.mutate({ productId: item.product_id, quantity: Math.min(next, item.inventory_quantity) })}
                        />
                      )}
                      <button type="button" className="link-button" disabled={updateQuantity.isPending} onClick={() => updateQuantity.mutate({ productId: item.product_id, quantity: 0 })}>
                        Remove<span className="visually-hidden"> {item.name}</span>
                      </button>
                    </div>
                  </div>
                  <span className="bag-line-total">{item.issue === "unavailable" ? "—" : formatPaise(item.line_total_paise)}</span>
                </li>
              ))}
            </ul>
          </section>
          <aside className="summary-panel" aria-label="Order summary">
            <p className="eyebrow">Summary</p>
            <dl className="summary-rows">
              <div><dt>Subtotal ({cart.data.item_count} {cart.data.item_count === 1 ? "item" : "items"})</dt><dd>{formatPaise(cart.data.subtotal_paise)}</dd></div>
              <div><dt>Delivery</dt><dd>Included</dd></div>
              <div className="summary-total"><dt>Total</dt><dd>{formatPaise(cart.data.subtotal_paise)}</dd></div>
            </dl>
            {hasIssues && <FormNotice tone="error">Some items need your attention before you can check out.</FormNotice>}
            {hasIssues ? (
              <button type="button" className="button-primary button-block" disabled>Checkout</button>
            ) : (
              <Link className="button-primary button-block" to="/checkout">Checkout <ArrowRight size={16} aria-hidden="true" /></Link>
            )}
            <p className="summary-note">Prices are confirmed again at checkout.</p>
          </aside>
        </div>
      )}
      {items.length > 0 && <div className="quiet-foot"><Link to="/shop"><ArrowLeft size={14} aria-hidden="true" /> Continue exploring</Link><span>NO RUSH. GOOD THINGS TAKE TIME.</span></div>}
    </main>
  );
}
