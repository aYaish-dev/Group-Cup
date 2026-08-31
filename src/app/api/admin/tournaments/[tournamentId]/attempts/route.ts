import { NextRequest, NextResponse } from "next/server";

import { tournamentAttemptsQuerySchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ tournamentId: string }> },
) {
  const { tournamentId } = await context.params;
  const parsed = tournamentAttemptsQuerySchema.safeParse({ tournamentId });
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("admin_list_tournament_attempts", {
    p_tournament_id: parsed.data.tournamentId,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ attempts: data ?? [] }, { headers: { "cache-control": "no-store" } });
}
