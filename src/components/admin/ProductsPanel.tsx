import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { ProductImage } from "@/components/storefront/ProductCard";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { Switch } from "@/components/ui/switch";
import { ADMIN_PAGE_SIZE, AdminError, listAdminProducts, setProductActive, type AdminProduct } from "@/lib/admin";
import { formatPaise } from "@/lib/money";

import { ProductDialog } from "./ProductDialog";

function adminErrorMessage(error: unknown): string {
  return error instanceof AdminError ? error.message : "That didn’t save. Please try again.";
}

export function ProductsPanel() {
  const queryClient = useQueryClient();
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminProduct | "new" | null>(null);

  const products = useQuery({
    queryKey: ["admin", "products", search, page],
    queryFn: () => listAdminProducts(search, page),
  });

  const toggle = useMutation({
    mutationFn: (input: { id: string; isActive: boolean }) => setProductActive(input.id, input.isActive),
    onSuccess: (_data, input) => {
      toast.success(input.isActive ? "Now visible in the shop" : "Hidden from the shop");
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (error) => toast.error(adminErrorMessage(error)),
  });

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSearch(term);
  };

  const rows = products.data?.products ?? [];
  const pageCount = Math.max(1, Math.ceil((products.data?.total ?? 0) / ADMIN_PAGE_SIZE));

  return (
    <section aria-label="Products">
      <div className="studio-toolbar">
        <form onSubmit={onSearch} role="search">
          <label className="visually-hidden" htmlFor="studio-search">Search products by name</label>
          <input id="studio-search" type="search" maxLength={100} placeholder="Search by name" value={term} onChange={(e) => setTerm(e.target.value)} />
        </form>
        <button type="button" className="button-primary" onClick={() => setEditing("new")}><Plus size={15} aria-hidden="true" /> Add a product</button>
      </div>

      {products.isPending && <LoadingLine label="Loading products" />}
      {products.isError && (
        <div className="results-empty">
          <p>{adminErrorMessage(products.error)}</p>
          <button type="button" className="button-ghost" onClick={() => void products.refetch()}>Try again</button>
        </div>
      )}
      {products.isSuccess && rows.length === 0 && (
        <div className="results-empty">
          <p className="eyebrow">{search ? "Nothing by that name" : "An empty shelf"}</p>
          <h2>{search ? "No products" : "Add your"}<br /><em>{search ? "match that." : "first product."}</em></h2>
          <p>{search ? "Try a different name." : "Products you add here appear in the shop as soon as you make them visible."}</p>
        </div>
      )}
      {rows.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th><span className="visually-hidden">Photo</span></th><th>Object</th><th className="num">Price</th><th className="num">Stock</th><th className="num">Sold</th><th>Visible</th><th><span className="visually-hidden">Actions</span></th></tr>
            </thead>
            <tbody>
              {rows.map((product) => (
                <tr key={product.id}>
                  <td className="studio-thumb"><ProductImage path={product.image_path} alt="" /></td>
                  <td>{product.name}<br /><span className="audit-change">{product.sku}</span></td>
                  <td className="num">{formatPaise(product.price_paise)}</td>
                  <td className="num">{product.inventory_quantity}</td>
                  <td className="num">{product.purchase_count}</td>
                  <td>
                    <Switch
                      checked={product.is_active}
                      disabled={toggle.isPending}
                      aria-label={`${product.name} visible in the shop`}
                      onCheckedChange={(checked) => toggle.mutate({ id: product.id, isActive: checked })}
                    />
                  </td>
                  <td><div className="studio-row-actions"><button type="button" className="button-ghost" onClick={() => setEditing(product)}>Edit<span className="visually-hidden"> {product.name}</span></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pageCount > 1 && (
        <nav className="pager" aria-label="Object pages">
          <button type="button" className="button-ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button type="button" className="button-ghost" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>Next</button>
        </nav>
      )}
      {editing && <ProductDialog product={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
