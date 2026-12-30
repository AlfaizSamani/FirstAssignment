import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";

import { PriceTag, ProductCard, ProductImage } from "@/components/storefront/ProductCard";
import { QuantityStepper } from "@/components/storefront/QuantityStepper";
import { StoreErrorState } from "@/components/storefront/StoreStates";
import { useCart, useCartActions, useTrackEvent } from "@/hooks/use-cart";
import { productImageUrl, productQuery } from "@/lib/catalogue";
import { recommendationsQuery } from "@/lib/recommendations";
import { isSupabaseConfigured } from "@/lib/store-availability";
import type { ProductDetail, Recommendation } from "@/lib/types";

export const Route = createFileRoute("/product/$slug")({
  loader: async ({ context, params }) => {
    if (!isSupabaseConfigured() || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(params.slug)) throw notFound();
    const product = await context.queryClient.ensureQueryData(productQuery(params.slug));
    if (!product) throw notFound();
    return {
      name: product.name,
      description: product.description.slice(0, 155),
      image: await productImageUrl(product.image_path),
    };
  },
  head: ({ loaderData }) => {
    const title = loaderData
      ? `${loaderData.name} — First Assignment`
      : "Object details — First Assignment";
    const description =
      loaderData?.description ||
      "Discover thoughtfully selected electronic objects from First Assignment.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "product" },
        { name: "twitter:card", content: "summary_large_image" },
        ...(loaderData?.image
          ? [
              { property: "og:image", content: loaderData.image },
              { name: "twitter:image", content: loaderData.image },
            ]
          : [{ name: "robots", content: loaderData ? "index" : "noindex" }]),
      ],
    };
  },
  component: ProductPage,
  notFoundComponent: ProductMissing,
  errorComponent: StoreErrorState,
});

function ProductMissing() {
  return (
    <main className="inner-page quiet-page product-page">
      <div className="page-kicker">
        <span>OBJECT / DETAILS</span>
        <span>THE EDIT</span>
      </div>
      <section className="quiet-empty" aria-labelledby="product-title">
        <p className="eyebrow">Not on the shelf</p>
        <h1 id="product-title">
          This object
          <br />
          <em>is still a thought.</em>
        </h1>
        <p className="quiet-description">
          We couldn’t find this object. It may have left the collection, or it isn’t ready to meet
          you yet.
        </p>
        <Link className="text-link" to="/shop">
          Explore the edit <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </section>
      <div className="quiet-foot">
        <Link to="/shop">
          <ArrowLeft size={14} aria-hidden="true" /> Back to shop
        </Link>
        <span>FIRST ASSIGNMENT · 001</span>
      </div>
    </main>
  );
}

function ProductPage() {
  const { slug } = Route.useParams();
  const { data: product } = useSuspenseQuery(productQuery(slug));
  if (!product) return <ProductMissing />;
  return <ProductView key={product.id} product={product} />;
}

function ProductView({ product }: { product: ProductDetail }) {
  const cart = useCart();
  const { addItem } = useCartActions();
  const track = useTrackEvent();
  const [quantity, setQuantity] = useState(1);

  useEffect(() => {
    track("product_view", product.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  const limit = cart.data?.max_quantity_per_item ?? 10;
  const inBag = cart.data?.items.find((i) => i.product_id === product.id)?.quantity ?? 0;
  const available = Math.max(0, Math.min(product.inventory_quantity, limit) - inBag);
  const soldOut = product.inventory_quantity <= 0;
  const chosen = Math.min(quantity, Math.max(1, available));

  return (
    <main className="inner-page product-page">
      <div className="page-kicker">
        <span>OBJECT / DETAILS</span>
        <span>{product.category_name ?? "THE EDIT"}</span>
      </div>
      <div className="product-detail">
        <ProductImage
          path={product.image_path}
          alt={product.name}
          eager
          categoryName={product.category_name}
        />
        <div className="product-info">
          <p className="eyebrow">{product.category_name ?? "Product details"}</p>
          <h1>{product.name}</h1>
          <PriceTag pricePaise={product.price_paise} originalPaise={product.original_price_paise} />
          {product.description && <p className="product-description">{product.description}</p>}
          {product.tags.length > 0 && (
            <div className="product-tags" aria-label="Tags">
              {product.tags.map((tag) => (
                <Link key={tag.slug} className="chip" to="/shop" search={{ tags: tag.slug }}>
                  {tag.name}
                </Link>
              ))}
            </div>
          )}
          <div className="product-buy">
            <QuantityStepper
              label={`Quantity of ${product.name}`}
              value={chosen}
              max={Math.max(1, available)}
              disabled={available <= 0}
              onChange={setQuantity}
            />
            <button
              type="button"
              className="button-primary"
              disabled={available <= 0 || addItem.isPending}
              onClick={() =>
                addItem.mutate(
                  { productId: product.id, quantity: chosen },
                  { onSuccess: () => setQuantity(1) },
                )
              }
            >
              {soldOut
                ? "Sold out"
                : available <= 0
                  ? "All available are in your bag"
                  : addItem.isPending
                    ? "Adding…"
                    : "Add to bag"}
              {!soldOut && available > 0 && <ArrowUpRight size={16} aria-hidden="true" />}
            </button>
          </div>
          <ul className="product-facts">
            {soldOut ? (
              <li className="stock-note-out">Currently sold out</li>
            ) : product.inventory_quantity <= 5 ? (
              <li className="stock-note-low">Only {product.inventory_quantity} left</li>
            ) : (
              <li>In stock</li>
            )}
            {inBag > 0 && <li>{inBag} already in your bag</li>}
            <li>Ref. {product.sku}</li>
          </ul>
        </div>
      </div>
      <Recommendations productId={product.id} />
      <div className="quiet-foot">
        <Link to="/shop">
          <ArrowLeft size={14} aria-hidden="true" /> Back to shop
        </Link>
        <span>FIRST ASSIGNMENT · 001</span>
      </div>
    </main>
  );
}

/** Why a product was suggested, in plain words (from the scoring rules, not invented here). */
function explain(rec: Recommendation): string {
  if (rec.is_fallback) return "Popular with our customers";
  return rec.reasons
    .filter((r) => r.rule !== "popularity" && r.rule !== "recent_purchases")
    .map((r) => r.detail)
    .join(" · ");
}

function Recommendations({ productId }: { productId: string }) {
  const { data, isPending, isError } = useQuery(recommendationsQuery(productId, 4));
  // Recommendations are an extra: while loading, on error or when empty, the section stays out of the way.
  if (isPending || isError || data.length === 0) return null;
  return (
    <section className="related" aria-labelledby="related-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Chosen to go with it</p>
          <h2 id="related-title">
            You might also <em>consider.</em>
          </h2>
        </div>
      </div>
      <div className="product-grid product-grid-four">
        {data.map((rec) => (
          <ProductCard key={rec.id} product={rec} note={explain(rec)} />
        ))}
      </div>
    </section>
  );
}
