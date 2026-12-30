import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { CART_QUERY_KEY, forgetCsrfToken, getCsrfToken, useMergeGuestCart } from "@/hooks/use-cart";
import { isSupabaseConfigured } from "@/lib/store-availability";
import { getSupabase } from "@/lib/supabase/client";

type AuthContextValue = {
  /** False until the stored session has been restored in this browser. */
  ready: boolean;
  user: User | null;
  /** UI hint only. Every admin action is authorised again by the database. */
  isAdmin: boolean;
  adminChecked: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  ready: false,
  user: null,
  isAdmin: false,
  adminChecked: false,
  signOut: async () => undefined,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isSupabaseConfigured();
  const queryClient = useQueryClient();
  const router = useRouter();
  const mergeGuestCart = useMergeGuestCart();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(!configured);
  const lastUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    const supabase = getSupabase();

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      setReady(true);

      if (event === "INITIAL_SESSION") {
        lastUserId.current = nextUser?.id ?? null;
        return;
      }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT") return;
      // Supabase re-emits SIGNED_IN on tab focus; only react to a real change of identity.
      const changed = (nextUser?.id ?? null) !== lastUserId.current;
      lastUserId.current = nextUser?.id ?? null;
      if (!changed) return;

      // Never call Supabase from inside this callback: defer.
      setTimeout(() => {
        void (async () => {
          if (event === "SIGNED_IN") {
            try {
              const result = await mergeGuestCart({ data: { csrfToken: await getCsrfToken() } });
              if (result.ok && result.data.merged) {
                const notes = [...result.data.adjusted, ...result.data.skipped];
                toast.success(
                  notes.length > 0
                    ? "Your bag came with you. Some items were adjusted to what’s available."
                    : "Your bag came with you.",
                );
              } else if (!result.ok && result.code === "CSRF_FAILED") {
                forgetCsrfToken();
              }
            } catch {
              // The customer's own cart still loads below.
            }
          } else {
            queryClient.removeQueries({ queryKey: ["orders"] });
            queryClient.removeQueries({ queryKey: ["admin"] });
            queryClient.removeQueries({ queryKey: ["is-admin"] });
          }
          await queryClient.invalidateQueries({ queryKey: CART_QUERY_KEY });
          void router.invalidate();
        })();
      }, 0);
    });

    return () => data.subscription.unsubscribe();
  }, [configured, mergeGuestCart, queryClient, router]);

  const adminQuery = useQuery({
    queryKey: ["is-admin", user?.id],
    enabled: configured && Boolean(user),
    staleTime: 60_000,
    queryFn: async () => {
      if (!user) return false;
      const { data, error } = await getSupabase().rpc("has_role", { _user_id: user.id, _role: "admin" });
      if (error) return false;
      return data === true;
    },
  });

  const signOut = useCallback(async () => {
    if (!configured) return;
    await queryClient.cancelQueries();
    await getSupabase().auth.signOut();
    void router.navigate({ to: "/", replace: true });
  }, [configured, queryClient, router]);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      user,
      isAdmin: adminQuery.data === true,
      adminChecked: !user || adminQuery.isFetched,
      signOut,
    }),
    [ready, user, adminQuery.data, adminQuery.isFetched, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
