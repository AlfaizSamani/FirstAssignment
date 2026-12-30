import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { LoadingLine } from "@/components/storefront/StoreStates";
import { isSupabaseConfigured } from "@/lib/store-availability";
import { getSupabase } from "@/lib/supabase/client";

// Signed-in area. This gate only decides what to SHOW; the data behind these pages is
// protected by Row Level Security in the database, whatever the browser does.
export const Route = createFileRoute("/_authenticated")({
  // The session lives in the browser, so the gate runs there.
  ssr: false,
  beforeLoad: async ({ location }) => {
    if (!isSupabaseConfigured()) return;
    const { data } = await getSupabase().auth.getUser();
    if (!data.user) {
      throw redirect({ to: "/auth", search: { redirect: location.href } });
    }
  },
  pendingComponent: () => (
    <main className="inner-page"><LoadingLine label="Checking your sign-in" /></main>
  ),
  component: () => <Outlet />,
});
