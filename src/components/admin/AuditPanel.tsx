import { useQuery } from "@tanstack/react-query";

import { LoadingLine } from "@/components/storefront/StoreStates";
import { listAuditLog, type AuditEntry } from "@/lib/admin";

const TABLE_LABELS: Record<string, string> = {
  products: "Object",
  categories: "Category",
  tags: "Tag",
  product_tags: "Object tag",
  user_roles: "Role",
  store_settings: "Store settings",
};

/** Lists which fields changed. Values are rendered as plain text by React (never as HTML). */
function describe(entry: AuditEntry): string {
  const subject = String(entry.new_data?.["name"] ?? entry.old_data?.["name"] ?? entry.row_pk ?? "");
  if (entry.action !== "update" || !entry.old_data || !entry.new_data) return subject;
  const changed = Object.keys(entry.new_data).filter(
    (key) => key !== "updated_at" && JSON.stringify(entry.new_data?.[key]) !== JSON.stringify(entry.old_data?.[key]),
  );
  return `${subject}: ${changed.join(", ").replace(/_/g, " ") || "no visible change"}`;
}

export function AuditPanel() {
  const log = useQuery({ queryKey: ["admin", "audit"], queryFn: listAuditLog });
  return (
    <section aria-label="Recent activity">
      {log.isPending && <LoadingLine label="Loading activity" />}
      {log.isError && <p className="field-error">We couldn’t load the activity log. Please refresh the page.</p>}
      {log.isSuccess && log.data.length === 0 && (
        <div className="results-empty"><p className="eyebrow">Quiet so far</p><p>Changes to objects, categories, tags and roles are recorded here.</p></div>
      )}
      {log.isSuccess && log.data.length > 0 && (
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>When</th><th>What</th><th>Action</th><th>Detail</th><th>By</th></tr></thead>
            <tbody>
              {log.data.map((entry) => (
                <tr key={entry.id}>
                  <td className="audit-change">{new Date(entry.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>{TABLE_LABELS[entry.table_name] ?? entry.table_name}</td>
                  <td><span className="status-pill">{entry.action}</span></td>
                  <td className="audit-change">{describe(entry)}</td>
                  <td className="audit-change">{entry.actor_id ? `${entry.actor_id.slice(0, 8)}…` : "Database owner"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
