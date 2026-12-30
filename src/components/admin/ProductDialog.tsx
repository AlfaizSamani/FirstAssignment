import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field, FormNotice } from "@/components/storefront/Field";
import { ProductImage } from "@/components/storefront/ProductCard";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AdminError, saveProduct, uploadProductImage, type AdminProduct } from "@/lib/admin";
import { categoriesQuery, tagsQuery } from "@/lib/catalogue";
import { paiseToRupeeInput, rupeesToPaise } from "@/lib/money";
import { productFormSchema, slugify } from "@/lib/validation";

const NO_CATEGORY = "none";

type Draft = {
  name: string;
  slug: string;
  sku: string;
  description: string;
  categoryId: string;
  price: string;
  originalPrice: string;
  inventory: string;
  isActive: boolean;
  tagIds: string[];
  imagePath: string | null;
};

function toDraft(product: AdminProduct | null): Draft {
  return {
    name: product?.name ?? "",
    slug: product?.slug ?? "",
    sku: product?.sku ?? "",
    description: product?.description ?? "",
    categoryId: product?.category_id ?? NO_CATEGORY,
    price: product ? paiseToRupeeInput(product.price_paise) : "",
    originalPrice: product?.original_price_paise ? paiseToRupeeInput(product.original_price_paise) : "",
    inventory: product ? String(product.inventory_quantity) : "0",
    isActive: product?.is_active ?? false,
    tagIds: product?.product_tags.map((t) => t.tag_id) ?? [],
    imagePath: product?.image_path ?? null,
  };
}

export function ProductDialog({ product, onClose }: { product: AdminProduct | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const categories = useQuery(categoriesQuery());
  const tags = useQuery(tagsQuery());
  const [draft, setDraft] = useState<Draft>(() => toDraft(product));
  const [slugTouched, setSlugTouched] = useState(Boolean(product));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);

  const patch = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));

  const upload = useMutation({
    mutationFn: uploadProductImage,
    onSuccess: (path) => patch({ imagePath: path }),
    onError: (error) => toast.error(error instanceof AdminError ? error.message : "The image didn’t upload. Please try again."),
  });

  const save = useMutation({
    mutationFn: async () => {
      const price = rupeesToPaise(draft.price);
      const original = draft.originalPrice.trim() ? rupeesToPaise(draft.originalPrice) : null;
      const inventory = /^\d{1,7}$/.test(draft.inventory.trim()) ? Number.parseInt(draft.inventory, 10) : Number.NaN;
      const next: Record<string, string> = {};
      if (price === null) next["price"] = "Enter a price in rupees, e.g. 1299 or 1299.50";
      if (draft.originalPrice.trim() && original === null) next["originalPrice"] = "Enter a valid amount";
      if (price !== null && original !== null && original < price) next["originalPrice"] = "Must be higher than the price";
      if (Number.isNaN(inventory)) next["inventory"] = "Enter a whole number";

      const parsed = productFormSchema.safeParse({
        name: draft.name,
        slug: draft.slug,
        sku: draft.sku,
        description: draft.description,
        category_id: draft.categoryId === NO_CATEGORY ? null : draft.categoryId,
        price_paise: price ?? 0,
        original_price_paise: original,
        inventory_quantity: Number.isNaN(inventory) ? 0 : inventory,
        is_active: draft.isActive,
      });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? "");
          const field = key === "price_paise" ? "price" : key === "inventory_quantity" ? "inventory" : key;
          if (!next[field]) next[field] = issue.message;
        }
      }
      setErrors(next);
      if (!parsed.success || Object.keys(next).length > 0) throw new AdminError("Please check the highlighted fields.");
      return saveProduct(product?.id ?? null, parsed.data, draft.imagePath, draft.tagIds);
    },
    onSuccess: () => {
      toast.success(product ? "Object updated" : "Object added");
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      onClose();
    },
    onError: (error) => setFailure(error instanceof AdminError ? error.message : "That didn’t save. Please try again."),
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (save.isPending || upload.isPending) return;
    setFailure(null);
    save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto rounded-none">
        <DialogHeader>
          <DialogTitle>{product ? "Edit product" : "Add a product"}</DialogTitle>
          <DialogDescription>Prices are in rupees. Products hidden from the shop cannot be purchased.</DialogDescription>
        </DialogHeader>
        <form className="studio-dialog-form" onSubmit={onSubmit} noValidate>
          {failure && <FormNotice tone="error">{failure}</FormNotice>}
          <div className="form-grid">
            <Field
              id="p-name" className="field-wide" label="Name" maxLength={160} value={draft.name} error={errors["name"]}
              onChange={(e) => patch(slugTouched ? { name: e.target.value } : { name: e.target.value, slug: slugify(e.target.value) })}
            />
            <Field id="p-slug" label="Web address ending" maxLength={160} value={draft.slug} error={errors["slug"]} hint="Lowercase letters, numbers and hyphens"
              onChange={(e) => { setSlugTouched(true); patch({ slug: e.target.value }); }} />
            <Field id="p-sku" label="SKU" maxLength={64} value={draft.sku} error={errors["sku"]} onChange={(e) => patch({ sku: e.target.value })} />
            <Field id="p-price" label="Price (₹)" inputMode="decimal" maxLength={12} value={draft.price} error={errors["price"]} onChange={(e) => patch({ price: e.target.value })} />
            <Field id="p-original" label="Original price (₹, optional)" inputMode="decimal" maxLength={12} value={draft.originalPrice} error={errors["originalPrice"]} onChange={(e) => patch({ originalPrice: e.target.value })} />
            <Field id="p-stock" label="Units in stock" inputMode="numeric" maxLength={7} value={draft.inventory} error={errors["inventory"]} onChange={(e) => patch({ inventory: e.target.value.replace(/\D/g, "") })} />
            <div className="field">
              <label id="p-category-label">Category</label>
              <Select value={draft.categoryId} onValueChange={(value) => patch({ categoryId: value })}>
                <SelectTrigger aria-labelledby="p-category-label" className="h-11 rounded-none">
                  <SelectValue>{(categories.data ?? []).find((c) => c.id === draft.categoryId)?.name ?? "No category"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CATEGORY}>No category</SelectItem>
                  {(categories.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className={`field field-wide${errors["description"] ? " field-invalid" : ""}`}>
              <label htmlFor="p-description">Description</label>
              <textarea id="p-description" maxLength={5000} value={draft.description} onChange={(e) => patch({ description: e.target.value })} />
              {errors["description"] && <p className="field-error">{errors["description"]}</p>}
              <p className="field-hint">Plain text. It is shown exactly as typed.</p>
            </div>
            <div className="field field-wide">
              <label htmlFor="p-image">Photo</label>
              <div className="image-field">
                <div className="studio-thumb"><ProductImage path={draft.imagePath} alt="" /></div>
                <div>
                  <input
                    id="p-image" type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={upload.isPending}
                    style={{ minHeight: 0, padding: 8 }}
                    onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); e.target.value = ""; }}
                  />
                  <p className="field-hint">{upload.isPending ? "Uploading…" : "JPG, PNG, WebP or AVIF, up to 5 MB."}</p>
                  {draft.imagePath && <button type="button" className="link-button" onClick={() => patch({ imagePath: null })}>Remove photo</button>}
                </div>
              </div>
            </div>
            {(tags.data ?? []).length > 0 && (
              <fieldset className="field field-wide" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend style={{ marginBottom: 9, fontSize: 11, fontWeight: 500 }}>Tags</legend>
                <div className="check-grid">
                  {(tags.data ?? []).map((tag) => (
                    <label key={tag.id}>
                      <input
                        type="checkbox" checked={draft.tagIds.includes(tag.id)}
                        onChange={(e) => patch({ tagIds: e.target.checked ? [...draft.tagIds, tag.id] : draft.tagIds.filter((id) => id !== tag.id) })}
                      />
                      {tag.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="field field-wide check-grid">
              <label><input type="checkbox" checked={draft.isActive} onChange={(e) => patch({ isActive: e.target.checked })} /> Visible in the shop</label>
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
            <button type="button" className="button-ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="button-primary" disabled={save.isPending || upload.isPending}>{save.isPending ? "Saving…" : product ? "Save changes" : "Add product"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
