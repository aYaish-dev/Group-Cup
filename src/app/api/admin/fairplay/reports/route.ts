import { NextRequest, NextResponse } from "next/server";

import { fairplayReportsQuerySchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const tournamentIdParam = request.nextUrl.searchParams.get("tournamentId");
  const parsed = fairplayReportsQuerySchema.safeParse({
    tournamentId: tournamentIdParam || undefined,
  });
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("admin_list_fairplay_reports", {
    p_tournament_id: parsed.data.tournamentId || null,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ reports: data ?? [] }, { headers: { "cache-control": "no-store" } });
}
