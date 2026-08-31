import { NextRequest, NextResponse } from "next/server";

import { seasonStandingsQuerySchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const seasonIdParam = request.nextUrl.searchParams.get("seasonId");
  const parsed = seasonStandingsQuerySchema.safeParse({
    seasonId: seasonIdParam || undefined,
  });
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("get_season_standings", {
    p_season_id: parsed.data.seasonId || null,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ standings: data ?? [] }, { headers: { "cache-control": "no-store" } });
}
