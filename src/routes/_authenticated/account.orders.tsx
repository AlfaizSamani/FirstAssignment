import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ArrowUpRight, PackageCheck } from "lucide-react";

import { BackendNotice } from "@/components/storefront/StoreShell";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { useAuth } from "@/hooks/use-auth";
import { formatPaise } from "@/lib/money";
import { ORDERS_PAGE_SIZE, myOrdersQuery } from "@/lib/orders";
import { isSupabaseConfigured } from "@/lib/store-availability";

export const Route = createFileRoute("/_authenticated/account/orders")({
  validateSearch: (s: Record<string, unknown>): { page?: number } => {
    const page = Number(s["page"]);
    return Number.isInteger(page) && page > 1 && page <= 10_000 ? { page } : {};
  },
  head: () => ({
    meta: [
      { title: "Order history — First Assignment" },
      { name: "description", content: "Review your past First Assignment purchases." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Order history — First Assignment" },
      { property: "og:description", content: "Your First Assignment order history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OrdersPage,
});

function OrdersPage() {
  const configured = isSupabaseConfigured();
  const { user } = useAuth();
  const { page = 1 } = Route.useSearch();
  const orders = useQuery({ ...myOrdersQuery(user?.id ?? "", page), enabled: configured && Boolean(user) });
  const list = orders.data?.orders ?? [];
  const pageCount = Math.max(1, Math.ceil((orders.data?.total ?? 0) / ORDERS_PAGE_SIZE));
  const showList = list.length > 0;

  return (
    <main className={`inner-page orders-page${showList ? "" : " quiet-page"}`}>
      <div className="page-kicker"><span>YOUR SPACE / 03</span><span>ORDER HISTORY</span></div>
      {configured && (orders.isPending || !user) && <LoadingLine label="Gathering your orders" />}
      {orders.isError && (
        <section className="results-empty">
          <p className="eyebrow">A small interruption</p>
          <p>We couldn’t load your orders. Please try again.</p>
          <button type="button" className="button-primary" onClick={() => void orders.refetch()}>Try again</button>
        </section>
      )}
      {(!configured || (orders.isSuccess && !showList)) && (
        <section className="quiet-empty" aria-labelledby="orders-title">
          <div className="quiet-icon"><PackageCheck size={24} strokeWidth={1.2} aria-hidden="true" /></div>
          <p className="eyebrow">A record of good finds</p>
          <h1 id="orders-title">Your history<br /><em>starts here.</em></h1>
          <p className="quiet-description">
            {configured ? "You haven’t placed an order yet. When you do, it will be kept here, visible only to you." : "Sign-in and private order history will be available when the store’s secure data connection is ready."}
          </p>
          {!configured && <BackendNotice compact />}
          <Link className="text-link" to="/shop">Explore the edit <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </section>
      )}
      {showList && (
        <section style={{ padding: "44px 0 50px" }} aria-labelledby="orders-heading">
          <h1 className="flow-title" id="orders-heading">Your <em>orders.</em></h1>
          {list.map((order) => (
            <article className="order-card" key={order.id}>
              <div className="order-card-head">
                <h2><Link to="/order/$orderNumber" params={{ orderNumber: order.order_number }}>{order.order_number}</Link></h2>
                <p>{new Date(order.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}</p>
                <span className="status-pill status-pill-on">{order.order_status.replace(/_/g, " ")}</span>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead><tr><th>Object</th><th className="num">Price paid</th><th className="num">Qty</th><th className="num">Total</th></tr></thead>
                  <tbody>
                    {order.order_items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.product_name_snapshot}</td>
                        <td className="num">{formatPaise(item.unit_price_paise)}</td>
                        <td className="num">{item.quantity}</td>
                        <td className="num">{formatPaise(item.line_total_paise)}</td>
                      </tr>
                    ))}
                    <tr><td colSpan={3}><strong>Order total</strong></td><td className="num"><strong>{formatPaise(order.total_paise)}</strong></td></tr>
                  </tbody>
                </table>
              </div>
            </article>
          ))}
          {pageCount > 1 && (
            <nav className="pager" aria-label="Order pages">
              {page > 1 ? <Link from={Route.fullPath} to="." search={page - 1 > 1 ? { page: page - 1 } : {}}><ArrowLeft size={14} aria-hidden="true" /> Newer</Link> : <span className="pager-off"><ArrowLeft size={14} aria-hidden="true" /> Newer</span>}
              <span>Page {page} of {pageCount}</span>
              {page < pageCount ? <Link from={Route.fullPath} to="." search={{ page: page + 1 }}>Older <ArrowRight size={14} aria-hidden="true" /></Link> : <span className="pager-off">Older <ArrowRight size={14} aria-hidden="true" /></span>}
            </nav>
          )}
        </section>
      )}
      <div className="quiet-foot"><Link to="/"><ArrowLeft size={14} aria-hidden="true" /> Back to First Assignment</Link><span>ORDERS ARE PRIVATE TO YOU</span></div>
    </main>
  );
}
