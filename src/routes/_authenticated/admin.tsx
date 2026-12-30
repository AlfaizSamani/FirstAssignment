import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, Boxes } from "lucide-react";

import { AdminStudio } from "@/components/admin/AdminStudio";
import { BackendNotice } from "@/components/storefront/StoreShell";
import { LoadingLine } from "@/components/storefront/StoreStates";
import { useAuth } from "@/hooks/use-auth";
import { isSupabaseConfigured } from "@/lib/store-availability";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Catalogue studio — First Assignment" },
      { name: "description", content: "The private catalogue studio for First Assignment." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Catalogue studio — First Assignment" },
      { property: "og:description", content: "Manage the First Assignment product catalogue." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const configured = isSupabaseConfigured();
  const { user, isAdmin, adminChecked } = useAuth();
  const checking = configured && (!user || !adminChecked);
  const allowed = configured && Boolean(user) && adminChecked && isAdmin;

  return (
    <main className={`inner-page admin-page${allowed ? "" : " quiet-page"}`}>
      <div className="page-kicker"><span>PRIVATE WORKSPACE / 01</span><span>CATALOGUE STUDIO</span></div>
      {checking && <LoadingLine label="Checking studio access" />}
      {allowed && <AdminStudio />}
      {!checking && !allowed && (
        <section className="quiet-empty" aria-labelledby="admin-title">
          <div className="quiet-icon"><Boxes size={24} strokeWidth={1.2} aria-hidden="true" /></div>
          <p className="eyebrow">For the people behind the edit</p>
          <h1 id="admin-title">{configured ? "The studio" : "The studio"}<br /><em>{configured ? "is by invitation." : "is getting ready."}</em></h1>
          <p className="quiet-description">
            {configured
              ? "This account doesn’t have studio access. Administrators are appointed by the store owner, never from this page."
              : "The catalogue studio will be available to verified administrators after the private Supabase project is connected."}
          </p>
          {!configured && <BackendNotice compact />}
          <Link className="text-link" to={configured ? "/shop" : "/auth"}>{configured ? "Back to the edit" : "Account access"} <ArrowUpRight size={15} aria-hidden="true" /></Link>
        </section>
      )}
      <div className="quiet-foot"><Link to="/"><ArrowLeft size={14} aria-hidden="true" /> Back to the storefront</Link><span>ADMIN ACCESS IS VERIFIED SERVER-SIDE</span></div>
    </main>
  );
}
