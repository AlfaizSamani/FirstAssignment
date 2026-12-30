import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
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

import { productImageQuery } from "@/lib/catalogue";
import { formatPaise } from "@/lib/money";

const PRODUCT_IMAGE_ICONS: Array<[string, LucideIcon]> = [
  ["phone", Smartphone],
  ["mobile", Smartphone],
  ["laptop", Laptop],
  ["workspace", Laptop],
  ["audio", Headphones],
  ["gaming", Gamepad2],
  ["camera", Camera],
  ["photography", Camera],
  ["smart home", Lightbulb],
  ["network", Wifi],
  ["accessor", Package],
  ["tablet", Tablet],
];

function imageCategory(categoryName?: string) {
  const normalized = categoryName?.toLowerCase() ?? "";
  const slug = normalized.replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "other";
  const Icon =
    PRODUCT_IMAGE_ICONS.find(([keyword]) => normalized.includes(keyword))?.[1] ?? Package;
  return { slug, Icon };
}

export function ProductImage({
  path,
  alt,
  eager = false,
  categoryName,
}: {
  path: string | null;
  alt: string;
  eager?: boolean;
  categoryName?: string | null;
}) {
  const { data: url, isError } = useQuery(productImageQuery(path));
  const category = imageCategory(categoryName ?? undefined);
  const PlaceholderIcon = category.Icon;
  if (!path || isError) {
    return (
      <div
        className={`product-image product-image-empty product-image-empty-${category.slug}`}
        data-category={category.slug}
        role="img"
        aria-label={`${alt} (${path ? "photo unavailable" : "no photo yet"})`}
      >
        <PlaceholderIcon
          className="product-image-placeholder-icon"
          strokeWidth={1.15}
          aria-hidden="true"
        />
        <span className="product-image-placeholder-label">
          {path ? "Photo unavailable" : "Photo not added"}
        </span>
      </div>
    );
  }
  if (!url) {
    return (
      <div
        className="product-image product-image-empty"
        role="img"
        aria-label={`${alt} (loading photo)`}
      />
    );
  }
  return (
    <div className="product-image">
      <img
        src={url}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        {...(eager ? { fetchPriority: "high" as const } : {})}
      />
    </div>
  );
}

export function PriceTag({
  pricePaise,
  originalPaise,
}: {
  pricePaise: number;
  originalPaise: number | null;
}) {
  return (
    <span className="price-tag">
      <span>{formatPaise(pricePaise)}</span>
      {originalPaise !== null && originalPaise > pricePaise && (
        <s aria-label={`Was ${formatPaise(originalPaise)}`}>{formatPaise(originalPaise)}</s>
      )}
    </span>
  );
}

type CardProduct = {
  slug: string;
  name: string;
  price_paise: number;
  original_price_paise: number | null;
  image_path: string | null;
  category_name: string | null;
  in_stock?: boolean;
};

export function ProductCard({
  product,
  index,
  note,
}: {
  product: CardProduct;
  index?: number;
  note?: string;
}) {
  return (
    <article className="product-card">
      <Link to="/product/$slug" params={{ slug: product.slug }} aria-label={product.name}>
        <ProductImage
          path={product.image_path}
          alt={product.name}
          categoryName={product.category_name}
        />
        <div className="product-card-meta">
          <span className="eyebrow">
            {index !== undefined ? `${String(index).padStart(2, "0")} / ` : ""}
            {product.category_name ?? "Product"}
          </span>
          {product.in_stock === false && (
            <span className="eyebrow product-card-soldout">Sold out</span>
          )}
        </div>
        <h3>{product.name}</h3>
        <PriceTag pricePaise={product.price_paise} originalPaise={product.original_price_paise} />
        {note && <p className="product-card-note">{note}</p>}
      </Link>
    </article>
  );
}
