import "server-only";

import type { createClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

export async function hasAuthenticatedSession(supabase: SupabaseServerClient) {
  const { data, error } = await supabase.auth.getClaims();
  return !error && Boolean(data?.claims.sub);
}

