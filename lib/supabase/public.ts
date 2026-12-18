import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Anon-key client with no session. Public release pages and the sitemap
 * use it so a request can never see another member's rows: there is no
 * user JWT, and the query stays on `barcodes`. */
export function createPublicClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }),
    },
  });
}
