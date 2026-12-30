import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Field } from "@/components/storefront/Field";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { AdminError, deleteCategory, deleteTag, saveCategory, saveTag } from "@/lib/admin";
import { categoriesQuery, tagsQuery } from "@/lib/catalogue";
import { categoryFormSchema, slugify, tagFormSchema } from "@/lib/validation";

type Row = { id: string; name: string; slug: string; description?: string };

/** Categories and tags share one editor: a name, a web-address slug, and (categories) a description. */
export function TaxonomyPanel({ kind }: { kind: "category" | "tag" }) {
  const isCategory = kind === "category";
  const queryClient = useQueryClient();
  const categories = useQuery({ ...categoriesQuery(), enabled: isCategory });
  const tags = useQuery({ ...tagsQuery(), enabled: !isCategory });
  const list = isCategory ? categories : tags;
  const rows: Row[] = list.data ?? [];

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const reset = () => {
    setEditingId(null);
    setName("");
    setSlug("");
    setDescription("");
    setSlugTouched(false);
    setErrors({});
  };
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: [isCategory ? "categories" : "tags"] });
    void queryClient.invalidateQueries({ queryKey: ["products"] });
  };
  const onError = (error: unknown) => toast.error(error instanceof AdminError ? error.message : "That didn’t save. Please try again.");

  const save = useMutation({
    mutationFn: async () => {
      const parsed = isCategory
        ? categoryFormSchema.safeParse({ name, slug, description })
        : tagFormSchema.safeParse({ name, slug });
      if (!parsed.success) {
        const next: Record<string, string> = {};
        for (const issue of parsed.error.issues) next[String(issue.path[0] ?? "")] ??= issue.message;
        setErrors(next);
        throw new AdminError("Please check the highlighted fields.");
      }
      setErrors({});
      if (isCategory) {
        const values = categoryFormSchema.parse({ name, slug, description });
        await saveCategory(editingId, values);
      } else {
        await saveTag(editingId, tagFormSchema.parse({ name, slug }));
      }
    },
    onSuccess: () => {
      toast.success(editingId ? "Saved" : isCategory ? "Category added" : "Tag added");
      reset();
      refresh();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: (id: string) => (isCategory ? deleteCategory(id) : deleteTag(id)),
    onSuccess: () => {
      toast.success("Removed");
      reset();
      refresh();
    },
    onError,
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!save.isPending) save.mutate();
  };
  const edit = (row: Row) => {
    setEditingId(row.id);
    setName(row.name);
    setSlug(row.slug);
    setDescription(row.description ?? "");
    setSlugTouched(true);
    setErrors({});
  };
  const label = isCategory ? "category" : "tag";

  return (
    <section aria-label={isCategory ? "Categories" : "Tags"}>
      <form className="studio-inline-form" onSubmit={onSubmit} noValidate>
        <Field id={`${kind}-name`} label={editingId ? `Rename ${label}` : `New ${label}`} maxLength={isCategory ? 80 : 60} value={name} error={errors["name"]}
          onChange={(e) => { setName(e.target.value); if (!slugTouched) setSlug(slugify(e.target.value)); }} />
        <Field id={`${kind}-slug`} label="Web address ending" maxLength={isCategory ? 80 : 60} value={slug} error={errors["slug"]}
          onChange={(e) => { setSlugTouched(true); setSlug(e.target.value); }} />
        {isCategory
          ? <Field id="category-description" label="Description (optional)" maxLength={2000} value={description} error={errors["description"]} onChange={(e) => setDescription(e.target.value)} />
          : <span />}
        <div style={{ display: "flex", gap: 10 }}>
          <button type="submit" className="button-primary" disabled={save.isPending}>{save.isPending ? "Saving…" : editingId ? "Save" : "Add"}</button>
          {editingId && <button type="button" className="button-ghost" onClick={reset}>Cancel</button>}
        </div>
      </form>

      {list.isPending && <LoadingLine label={`Loading ${isCategory ? "categories" : "tags"}`} />}
      {list.isError && <p className="field-error">We couldn’t load this list. Please refresh the page.</p>}
      {list.isSuccess && rows.length === 0 && (
        <div className="results-empty">
          <p className="eyebrow">Nothing here yet</p>
          <p>Add your first {label} above. {isCategory ? "Categories group products in the shop." : "Tags help customers filter and power recommendations."}</p>
        </div>
      )}
      {rows.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Name</th><th>Web address ending</th>{isCategory && <th>Description</th>}<th><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td className="audit-change">{row.slug}</td>
                  {isCategory && <td className="audit-change">{row.description}</td>}
                  <td>
                    <div className="studio-row-actions">
                      <button type="button" className="button-ghost" onClick={() => edit(row)}>Edit<span className="visually-hidden"> {row.name}</span></button>
                      <button type="button" className="link-button" disabled={remove.isPending}
                        onClick={() => { if (window.confirm(`Remove “${row.name}”? Products keep existing but lose this ${label}.`)) remove.mutate(row.id); }}>
                        Remove<span className="visually-hidden"> {row.name}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
