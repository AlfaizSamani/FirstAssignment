import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  Gamepad2,
  Headphones,
  Laptop,
  Lightbulb,
  Package,
  Smartphone,
  Tablet,
  Wifi,
  type LucideIcon,
} from "lucide-react";

import { ProductCard } from "@/components/storefront/ProductCard";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { categoriesQuery, productSearchQuery } from "@/lib/catalogue";
import type { Category, ProductSort } from "@/lib/types";
import { isSupabaseConfigured } from "@/lib/store-availability";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "First Assignment — tech for every day" },
      {
        name: "description",
        content:
          "Find useful phones, audio, computers and everyday electronics at First Assignment.",
      },
      { property: "og:title", content: "First Assignment — tech for every day" },
      {
        property: "og:description",
        content: "Find useful phones, audio, computers and everyday electronics.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

const CATEGORY_ORDER = [
  "smartphones",
  "laptops",
  "audio",
  "tablets",
  "gaming",
  "photography",
  "smart-home",
  "accessories",
  "networking",
  "workspace",
  "mobile",
];

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  smartphones: Smartphone,
  laptops: Laptop,
  audio: Headphones,
  tablets: Tablet,
  gaming: Gamepad2,
  photography: Camera,
  "smart-home": Lightbulb,
  accessories: Package,
  networking: Wifi,
  workspace: Laptop,
  mobile: Smartphone,
};

const CATEGORY_PHOTOS: Record<string, string> = {
  smartphones: "/category-phone.jpg",
  mobile: "/category-phone.jpg",
  laptops: "/category-laptop.jpg",
  workspace: "/category-laptop.jpg",
  audio: "/category-audio.jpg",
  gaming: "/category-gaming.jpg",
  "smart-home": "/category-smart-home.jpg",
};

function HomePage() {
  return (
    <main className="market-home">
      <section className="market-hero" aria-labelledby="home-title">
        <div className="market-hero-copy">
          <p className="market-kicker">
            <span /> Tech for every day
          </p>
          <h1 id="home-title">
            Good tech.
            <br />
            <em>Good days.</em>
          </h1>
          <p className="market-hero-description">
            Find the useful things that make work, home and downtime a little better.
          </p>
          <div className="market-hero-actions">
            <Link className="market-button market-button-light" to="/shop">
              Shop all products <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link className="market-hero-secondary" to="/" hash="popular-categories">
              Browse categories
            </Link>
          </div>
          <span className="market-hero-footnote">
            Phones · computers · audio · everyday essentials
          </span>
        </div>
        <div
          className="market-hero-image"
          role="img"
          aria-label="Laptop and everyday technology on a desk"
        >
          <span className="market-image-caption">Find your next everyday essential</span>
        </div>
        <span className="market-hero-orbit" aria-hidden="true" />
      </section>

      <div className="market-note-row" aria-label="Store information">
        <span>
          01 <b>Browse a considered catalogue</b>
        </span>
        <span>
          02 <b>See prices in Indian rupees</b>
        </span>
        <span>
          03 <b>Shop with or without an account</b>
        </span>
      </div>

      <HomeCategories />
      <ProductShelf
        title="Popular picks"
        eyebrow="A good place to start"
        sort="popular"
        id="popular-picks"
      />
      <section className="market-closer">
        <div>
          <p className="market-kicker">
            <span /> Keep looking
          </p>
          <h2>
            There’s more
            <br />
            <em>in the shop.</em>
          </h2>
        </div>
        <Link className="market-button market-button-dark" to="/shop">
          Explore all products <ArrowUpRight size={17} aria-hidden="true" />
        </Link>
      </section>
      <ProductShelf
        title="Recently added"
        eyebrow="Fresh from the catalogue"
        sort="newest"
        id="new-arrivals"
      />
    </main>
  );
}

function HomeCategories() {
  const categories = useQuery({ ...categoriesQuery(), enabled: isSupabaseConfigured() });
  if (!isSupabaseConfigured()) return null;
  if (categories.isPending) return <LoadingLine label="Loading categories" />;
  if (categories.isError) {
    return (
      <section className="market-section" id="popular-categories">
        <p className="market-load-error">Categories couldn’t load. Refresh to try again.</p>
      </section>
    );
  }

  const ordered = [...categories.data].sort((a, b) => {
    const first = CATEGORY_ORDER.indexOf(a.slug);
    const second = CATEGORY_ORDER.indexOf(b.slug);
    return (first < 0 ? Infinity : first) - (second < 0 ? Infinity : second);
  });

  return (
    <section className="market-section" id="popular-categories" aria-labelledby="category-heading">
      <div className="market-section-heading">
        <div>
          <p className="market-kicker">
            <span /> Find your kind of tech
          </p>
          <h2 id="category-heading">
            Shop by <em>category.</em>
          </h2>
        </div>
        <Link className="market-text-link" to="/shop">
          See everything <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {ordered.length ? (
        <div className="market-category-grid">
          {ordered.map((category, index) => (
            <CategoryTile key={category.id} category={category} index={index} />
          ))}
        </div>
      ) : (
        <p className="market-load-error">
          Categories are being added. Browse all products instead.
        </p>
      )}
    </section>
  );
}

function CategoryTile({ category, index }: { category: Category; index: number }) {
  const Icon = CATEGORY_ICONS[category.slug] ?? Package;
  const image = CATEGORY_PHOTOS[category.slug];

  return (
    <Link
      className={`market-category-card${image ? " has-category-image" : ""}`}
      to="/shop"
      search={{ category: category.slug }}
      aria-label={`Shop ${category.name}`}
    >
      {image ? (
        <img className="market-category-image" src={image} alt="" loading="lazy" />
      ) : (
        <span className={`market-category-art market-category-art-${index % 4}`} aria-hidden="true">
          <Icon size={58} strokeWidth={1.1} />
        </span>
      )}
      <span className="market-category-shade" aria-hidden="true" />
      <span className="market-category-icon" aria-hidden="true">
        <Icon size={18} strokeWidth={1.8} />
      </span>
      <span className="market-category-name">{category.name}</span>
      <span className="market-category-arrow" aria-hidden="true">
        <ArrowUpRight size={18} />
      </span>
    </Link>
  );
}

function ProductShelf({
  title,
  eyebrow,
  sort,
  id,
}: {
  title: string;
  eyebrow: string;
  sort: ProductSort;
  id: string;
}) {
  const products = useQuery({
    ...productSearchQuery({ sort, page: 1 }),
    enabled: isSupabaseConfigured(),
  });

  if (!isSupabaseConfigured()) return null;

  return (
    <section
      className="market-section market-product-shelf"
      id={id}
      aria-labelledby={`${id}-title`}
    >
      <div className="market-section-heading">
        <div>
          <p className="market-kicker">
            <span /> {eyebrow}
          </p>
          <h2 id={`${id}-title`}>{title}</h2>
        </div>
        <Link className="market-text-link" to="/shop">
          Shop all <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      {products.isPending ? (
        <LoadingLine label={`Loading ${title.toLowerCase()}`} />
      ) : products.isError ? (
        <div className="market-load-error">
          <p>{title} couldn’t load.</p>
          <button
            type="button"
            className="market-button market-button-dark"
            onClick={() => void products.refetch()}
          >
            Try again
          </button>
        </div>
      ) : products.data.items.length === 0 ? (
        <p className="market-load-error">
          Products will appear here soon. <Link to="/shop">Browse the shop</Link>
        </p>
      ) : (
        <div className="product-grid market-product-grid">
          {products.data.items.slice(0, 4).map((product, index) => (
            <ProductCard key={product.id} product={product} index={index + 1} />
          ))}
        </div>
      )}
    </section>
  );
}
