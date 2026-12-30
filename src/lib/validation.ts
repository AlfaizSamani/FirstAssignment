import { z } from "zod";

// Shared validation. The database re-validates everything; these give fast, friendly feedback.

export const PRODUCT_SORTS = ["newest", "price_asc", "price_desc", "popular"] as const;

const slug = z
  .string()
  .trim()
  .min(1, "Required")
  .max(160)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens");

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export const contactSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  full_name: z.string().trim().min(1, "Enter your full name").max(120),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+() -]{7,20}$/, "Enter a valid phone number"),
});

export const addressSchema = z.object({
  line1: z.string().trim().min(1, "Enter your address").max(200),
  line2: z.string().trim().max(200),
  city: z.string().trim().min(1, "Enter your city").max(100),
  state: z.string().trim().min(1, "Enter your state").max(100),
  postal_code: z
    .string()
    .trim()
    .regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit PIN code"),
});

export const checkoutSchema = contactSchema.extend(addressSchema.shape);
export type CheckoutForm = z.infer<typeof checkoutSchema>;

export const productFormSchema = z.object({
  name: z.string().trim().min(1, "Required").max(160),
  slug,
  sku: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{1,64}$/, "Letters, numbers, dot, dash or underscore"),
  description: z.string().trim().max(5000),
  category_id: z.guid().nullable(),
  price_paise: z.number().int().min(1, "Enter a price").max(1_000_000_000),
  original_price_paise: z.number().int().min(1).max(1_000_000_000).nullable(),
  inventory_quantity: z.number().int().min(0).max(1_000_000),
  is_active: z.boolean(),
});
export type ProductFormValues = z.infer<typeof productFormSchema>;

export const categoryFormSchema = z.object({
  name: z.string().trim().min(1, "Required").max(80),
  slug: slug.max(80),
  description: z.string().trim().max(2000),
});

export const tagFormSchema = z.object({
  name: z.string().trim().min(1, "Required").max(60),
  slug: slug.max(60),
});

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email").max(254);
export const passwordSchema = z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters");
