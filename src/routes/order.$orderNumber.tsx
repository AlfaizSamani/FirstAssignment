import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, PackageCheck } from "lucide-react";

import { FormNotice } from "@/components/storefront/Field";
import { LoadingLine, QuietState } from "@/components/storefront/StoreStates";
import { useAuth } from "@/hooks/use-auth";
import { fetchOrder } from "@/lib/checkout.functions";
import { formatPaise } from "@/lib/money";
import { isSupabaseConfigured } from "@/lib/store-availability";

export const Route = createFileRoute("/order/$orderNumber")({
  head: () => ({
    meta: [
      { title: "Order confirmation — First Assignment" },
      { name: "description", content: "Your First Assignment order confirmation." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Order confirmation — First Assignment" },
      { property: "og:description", content: "Your First Assignment order confirmation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OrderPage,
});

const ORDER_NUMBER = /^FA-[0-9]{6}-[0-9A-F]{8}$/;

function statusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

function OrderPage() {
  const { orderNumber } = Route.useParams();
  const { ready, user } = useAuth();
  const valid = ORDER_NUMBER.test(orderNumber);
  // Loaded in the browser: ownership is proven by the customer's sign-in or the guest cookie.
  const order = useQuery({
    queryKey: ["order", orderNumber],
    queryFn: () => fetchOrder({ data: { orderNumber } }),
    enabled: isSupabaseConfigured() && valid && ready,
    staleTime: 60_000,
  });

  const data = order.data;
  return (
    <main className={`inner-page${data ? "" : " quiet-page"}`}>
      <div className="page-kicker"><span>THE FINAL STEP / 02</span><span>CONFIRMATION</span></div>
      {valid && (order.isPending || !ready) && isSupabaseConfigured() && <LoadingLine label="Finding your order" />}
      {(!valid || !isSupabaseConfigured() || order.isError || (order.isSuccess && !data)) && (
        <QuietState
          icon={<PackageCheck size={24} strokeWidth={1.2} aria-hidden="true" />}
          eyebrow="Orders are private"
          title="We can’t show"
          emphasis="this order here."
          description="Orders can only be opened by the person who placed them, from the same browser or account."
        >
          <Link className="text-link" to={user ? "/account/orders" : "/auth"}>{user ? "Your order history" : "Sign in"} <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </QuietState>
      )}
      {data && (
        <div className="flow-layout">
          <section aria-labelledby="order-title">
            <h1 className="flow-title" id="order-title">Thank you.<br /><em>It’s yours.</em></h1>
            <FormNotice>
              <strong>Simulated payment — no money was taken.</strong>
              This store is a demonstration. Your order is recorded, but nothing was charged and nothing will be shipped.
            </FormNotice>
            <dl className="order-meta">
              <div><dt>Order number</dt><dd>{data.order_number}</dd></div>
              <div><dt>Placed</dt><dd>{new Date(data.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
              <div><dt>Status</dt><dd style={{ textTransform: "capitalize" }}>{statusLabel(data.order_status)}</dd></div>
              <div><dt>Payment</dt><dd style={{ textTransform: "capitalize" }}>{statusLabel(data.payment_status)}</dd></div>
            </dl>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Object</th><th className="num">Price</th><th className="num">Qty</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {data.items.map((item) => (
                    <tr key={`${item.sku}-${item.unit_price_paise}`}>
                      <td>{item.name}</td>
                      <td className="num">{formatPaise(item.unit_price_paise)}</td>
                      <td className="num">{item.quantity}</td>
                      <td className="num">{formatPaise(item.line_total_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <aside className="summary-panel" aria-label="Order totals and delivery">
            <p className="eyebrow">Summary</p>
            <dl className="summary-rows">
              <div><dt>Subtotal</dt><dd>{formatPaise(data.subtotal_paise)}</dd></div>
              <div><dt>Delivery</dt><dd>Included</dd></div>
              <div className="summary-total"><dt>Total</dt><dd>{formatPaise(data.total_paise)}</dd></div>
            </dl>
            <p className="eyebrow">Delivering to</p>
            <p className="summary-note" style={{ marginTop: 0, color: "var(--soft-ink)", fontSize: 12 }}>
              {data.shipping_address.full_name}<br />
              {data.shipping_address.line1}{data.shipping_address.line2 ? `, ${data.shipping_address.line2}` : ""}<br />
              {data.shipping_address.city}, {data.shipping_address.state} {data.shipping_address.postal_code}<br />
              {data.shipping_address.email}
            </p>
            {!user && <p className="summary-note">You checked out as a guest, so this page opens only in this browser. Keep your order number.</p>}
          </aside>
        </div>
      )}
      <div className="quiet-foot"><Link to="/shop"><ArrowLeft size={14} aria-hidden="true" /> Back to the collection</Link><span>ORDERS ARE PRIVATE TO YOU</span></div>
    </main>
  );
}
