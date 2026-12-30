import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, ArrowUpRight, Search } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { ProductCard } from "@/components/storefront/ProductCard";
import { BackendNotice } from "@/components/storefront/StoreShell";
import { StoreErrorState } from "@/components/storefront/StoreStates";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTrackEvent } from "@/hooks/use-cart";
import { categoriesQuery, normaliseSort, productSearchQuery, tagsQuery, type CatalogueFilters } from "@/lib/catalogue";
import { isSupabaseConfigured } from "@/lib/store-availability";
import type { ProductSort } from "@/lib/types";

type ShopSearch = {
  q?: string;
  category?: string;
  tags?: string;
  min?: number;
  max?: number;
  sort?: ProductSort;
  page?: number;
};

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_RUPEES = 10_000_000;

function wholeNumber(value: unknown, max: number): number | undefined {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= max ? n : undefined;
}

// Every search parameter is validated and constrained before it is used.
function validateShopSearch(s: Record<string, unknown>): ShopSearch {
  const out: ShopSearch = {};
  const q = s["q"];
  if (typeof q === "string" && q.trim()) out.q = q.trim().slice(0, 100);
  const category = s["category"];
  if (typeof category === "string" && SLUG.test(category) && category.length <= 80) out.category = category;
  const tags = s["tags"];
  if (typeof tags === "string") {
    const list = tags.split(",").filter((t) => SLUG.test(t) && t.length <= 60).slice(0, 10);
    if (list.length > 0) out.tags = list.join(",");
  }
  const min = wholeNumber(s["min"], MAX_RUPEES);
  if (min !== undefined && min > 0) out.min = min;
  const max = wholeNumber(s["max"], MAX_RUPEES);
  if (max !== undefined && max > 0) out.max = max;
  const sort = normaliseSort(s["sort"]);
  if (sort !== "newest") out.sort = sort;
  const page = wholeNumber(s["page"], 10_000);
  if (page !== undefined && page > 1) out.page = page;
  return out;
}

function toFilters(search: ShopSearch): CatalogueFilters {
  const filters: CatalogueFilters = { sort: search.sort ?? "newest", page: search.page ?? 1 };
  if (search.q) filters.q = search.q;
  if (search.category) filters.category = search.category;
  if (search.tags) filters.tags = search.tags.split(",");
  if (search.min !== undefined) filters.minPaise = search.min * 100;
  if (search.max !== undefined) filters.maxPaise = search.max * 100;
  return filters;
}

/** Applies a change to the current filters; any change other than paging returns to page 1. */
function patchSearch(prev: ShopSearch, patch: { [K in keyof ShopSearch]?: ShopSearch[K] | undefined }): ShopSearch {
  const merged: Record<string, unknown> = { ...prev, page: undefined, ...patch };
  for (const key of Object.keys(merged)) {
    if (merged[key] === undefined || merged[key] === "") delete merged[key];
  }
  return validateShopSearch(merged);
}

export const Route = createFileRoute("/shop")({
  validateSearch: validateShopSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    if (!isSupabaseConfigured()) return;
    await Promise.all([
      context.queryClient.ensureQueryData(productSearchQuery(toFilters(deps))),
      context.queryClient.ensureQueryData(categoriesQuery()),
      context.queryClient.ensureQueryData(tagsQuery()),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Shop products — First Assignment" },
      { name: "description", content: "Shop considered electronics and useful everyday accessories at First Assignment." },
      { property: "og:title", content: "Shop products — First Assignment" },
      { property: "og:description", content: "Shop considered electronics and useful everyday accessories." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ShopPage,
  errorComponent: StoreErrorState,
  notFoundComponent: () => <ShopFrame><CatalogueEmpty connected /></ShopFrame>,
});

function ShopFrame({ children, toolbar }: { children: React.ReactNode; toolbar?: React.ReactNode }) {
  return (
    <main className="inner-page shop-page">
      <div className="page-kicker"><span>SHOP / PRODUCTS</span><span>FIRST ASSIGNMENT</span></div>
      <header className="page-intro shop-intro">
        <div><p className="eyebrow">Thoughtful technology for everyday life</p><h1>Shop <em>products.</em></h1></div>
        <p>Browse audio, workspace, mobile, smart home and everyday tech. Find something useful for your home, desk or next trip.</p>
      </header>
      {toolbar}
      {children}
      <div className="catalogue-bottom"><span>FIRST ASSIGNMENT · EST. 2026</span><Link to="/admin">Manage products <ArrowUpRight size={14} aria-hidden="true" /></Link></div>
    </main>
  );
}

function CatalogueEmpty({ connected }: { connected: boolean }) {
  return (
    <section className="catalogue-empty" aria-labelledby="catalogue-empty-title">
      <div className="catalogue-orbit" aria-hidden="true"><i /><b>FA</b><span>01</span></div>
      <div className="catalogue-empty-copy">
        <p className="eyebrow">A little room for what’s next</p>
        <h2 id="catalogue-empty-title">Good things<br /><em>take a minute.</em></h2>
        <p>We’re getting the shop ready. Products will appear here as soon as they are available.</p>
        {!connected && <BackendNotice compact />}
        <Link className="text-link" to="/">Back to home <ArrowLeft size={15} aria-hidden="true" /></Link>
      </div>
    </section>
  );
}

function ShopPage() {
  if (!isSupabaseConfigured()) {
    return (
      <ShopFrame
        toolbar={
          <div className="collection-toolbar">
            <span>0 products</span>
            <label className="search-unavailable"><Search size={16} aria-hidden="true" /><span>Search products</span></label>
            <span className="toolbar-sort">SORT / NEWEST</span>
          </div>
        }
      >
        <CatalogueEmpty connected={false} />
      </ShopFrame>
    );
  }
  return <LiveShop />;
}

const SORT_LABELS: Record<ProductSort, string> = {
  newest: "Newest",
  popular: "Most popular",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
};

function LiveShop() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const track = useTrackEvent();
  const { data: result } = useSuspenseQuery(productSearchQuery(toFilters(search)));
  const { data: categories } = useSuspenseQuery(categoriesQuery());
  const { data: tags } = useSuspenseQuery(tagsQuery());

  const [term, setTerm] = useState(search.q ?? "");
  const [min, setMin] = useState(search.min?.toString() ?? "");
  const [max, setMax] = useState(search.max?.toString() ?? "");
  useEffect(() => setTerm(search.q ?? ""), [search.q]);
  useEffect(() => {
    setMin(search.min?.toString() ?? "");
    setMax(search.max?.toString() ?? "");
  }, [search.min, search.max]);
  useEffect(() => {
    if (search.q) track("search", null, search.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.q]);

  const activeTags = search.tags ? search.tags.split(",") : [];
  const hasFilters = Boolean(search.q || search.category || search.tags || search.min !== undefined || search.max !== undefined);
  const pageCount = Math.max(1, Math.ceil(result.total / result.page_size));
  const firstIndex = (result.page - 1) * result.page_size;

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    void navigate({ to: ".", search: (prev) => patchSearch(prev, { q: term.trim() || undefined }) });
  };
  const submitPrice = (event: FormEvent) => {
    event.preventDefault();
    void navigate({
      to: ".",
      search: (prev) => patchSearch(prev, { min: wholeNumber(min, MAX_RUPEES), max: wholeNumber(max, MAX_RUPEES) }),
    });
  };
  const toggleTag = (slug: string): string | undefined => {
    const next = activeTags.includes(slug) ? activeTags.filter((t) => t !== slug) : [...activeTags, slug];
    return next.length > 0 ? next.join(",") : undefined;
  };

  const toolbar = (
    <>
      <div className="collection-toolbar">
        <span aria-live="polite">{result.total} {result.total === 1 ? "product" : "products"}</span>
        <form className="toolbar-search" role="search" onSubmit={submitSearch}>
          <Search size={16} aria-hidden="true" />
          <label className="visually-hidden" htmlFor="shop-search">Search products</label>
          <input id="shop-search" type="search" maxLength={100} placeholder="Search products" value={term} onChange={(e) => setTerm(e.target.value)} />
          <button type="submit">Search</button>
        </form>
        <div className="toolbar-sort-control">
          <span id="sort-label">Sort</span>
          <Select
            value={search.sort ?? "newest"}
            onValueChange={(value) => void navigate({ to: ".", search: (prev) => patchSearch(prev, { sort: normaliseSort(value) }) })}
          >
            <SelectTrigger aria-labelledby="sort-label"><SelectValue>{SORT_LABELS[search.sort ?? "newest"]}</SelectValue></SelectTrigger>
            <SelectContent>
              {(Object.keys(SORT_LABELS) as ProductSort[]).map((key) => (
                <SelectItem key={key} value={key}>{SORT_LABELS[key]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {(categories.length > 0 || tags.length > 0 || result.total > 0 || hasFilters) && (
        <div className="filter-bar">
          <div className="filter-groups">
            {categories.length > 0 && (
              <div className="filter-group">
                <span className="eyebrow">Category</span>
                <Link className="chip" from={Route.fullPath} to="." search={(prev) => patchSearch(prev, { category: undefined })} aria-current={!search.category ? "true" : undefined}>All</Link>
                {categories.map((c) => (
                  <Link key={c.id} className="chip" from={Route.fullPath} to="." search={(prev) => patchSearch(prev, { category: c.slug })} aria-current={search.category === c.slug ? "true" : undefined}>{c.name}</Link>
                ))}
              </div>
            )}
            {tags.length > 0 && (
              <div className="filter-group">
                <span className="eyebrow">Tags</span>
                {tags.map((t) => (
                  <Link key={t.id} className={`chip${activeTags.includes(t.slug) ? " chip-active" : ""}`} from={Route.fullPath} to="." search={(prev) => patchSearch(prev, { tags: toggleTag(t.slug) })} aria-pressed={activeTags.includes(t.slug)}>{t.name}</Link>
                ))}
              </div>
            )}
            {hasFilters && <Link className="filter-clear" to="/shop" search={search.sort ? { sort: search.sort } : {}}>Clear all filters</Link>}
          </div>
          <form className="price-filter" onSubmit={submitPrice} aria-label="Price range in rupees">
            <label className="visually-hidden" htmlFor="price-min">Minimum price in rupees</label>
            <input id="price-min" inputMode="numeric" pattern="[0-9]*" maxLength={8} placeholder="₹ min" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ""))} />
            <span aria-hidden="true">—</span>
            <label className="visually-hidden" htmlFor="price-max">Maximum price in rupees</label>
            <input id="price-max" inputMode="numeric" pattern="[0-9]*" maxLength={8} placeholder="₹ max" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, ""))} />
            <button className="button-ghost" type="submit">Apply</button>
          </form>
        </div>
      )}
    </>
  );

  return (
    <ShopFrame toolbar={toolbar}>
      {result.total === 0 && !hasFilters && <CatalogueEmpty connected />}
      {result.total === 0 && hasFilters && (
        <section className="results-empty" aria-labelledby="no-results-title">
          <p className="eyebrow">Nothing quite fits</p>
          <h2 id="no-results-title">No products<br /><em>match that.</em></h2>
          <p>Try a different word, a wider price range, or clear the filters to see the whole edit.</p>
          <Link className="text-link" to="/shop">See everything <ArrowRight size={15} aria-hidden="true" /></Link>
        </section>
      )}
      {result.items.length > 0 && (
        <>
          <div className="product-grid">
            {result.items.map((product, i) => (
              <ProductCard key={product.id} product={product} index={firstIndex + i + 1} />
            ))}
          </div>
          {pageCount > 1 && (
            <nav className="pager" aria-label="Pages">
              {result.page > 1 ? (
                <Link from={Route.fullPath} to="." search={(prev) => patchSearch(prev, { page: result.page - 1 })}><ArrowLeft size={14} aria-hidden="true" /> Previous</Link>
              ) : <span className="pager-off"><ArrowLeft size={14} aria-hidden="true" /> Previous</span>}
              <span>Page {result.page} of {pageCount}</span>
              {result.page < pageCount ? (
                <Link from={Route.fullPath} to="." search={(prev) => patchSearch(prev, { page: result.page + 1 })}>Next <ArrowRight size={14} aria-hidden="true" /></Link>
              ) : <span className="pager-off">Next <ArrowRight size={14} aria-hidden="true" /></span>}
            </nav>
          )}
        </>
      )}
      {result.items.length === 0 && result.total > 0 && (
        <section className="results-empty">
          <p className="eyebrow">Past the last page</p>
          <p>There are no products on this page.</p>
          <Link className="text-link" from={Route.fullPath} to="." search={(prev) => patchSearch(prev, {})}>Back to the first page <ArrowRight size={15} aria-hidden="true" /></Link>
        </section>
      )}
    </ShopFrame>
  );
}
