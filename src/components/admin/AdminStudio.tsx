import { useState } from "react";

import { AuditPanel } from "./AuditPanel";
import { ProductsPanel } from "./ProductsPanel";
import { TaxonomyPanel } from "./TaxonomyPanel";

type Tab = "products" | "categories" | "tags" | "activity";
const TABS: { id: Tab; label: string }[] = [
  { id: "products", label: "Products" },
  { id: "categories", label: "Categories" },
  { id: "tags", label: "Tags" },
  { id: "activity", label: "Activity" },
];

/** The catalogue studio. Rendered only for admins; every write is re-authorised by the database. */
export function AdminStudio() {
  const [tab, setTab] = useState<Tab>("products");
  return (
    <div className="studio">
      <div className="studio-head">
        <h1 className="flow-title">Manage <em>products.</em></h1>
      </div>
      <div className="segmented" role="tablist" aria-label="Studio sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === "products" && <ProductsPanel />}
      {tab === "categories" && <TaxonomyPanel kind="category" />}
      {tab === "tags" && <TaxonomyPanel kind="tag" />}
      {tab === "activity" && <AuditPanel />}
    </div>
  );
}
