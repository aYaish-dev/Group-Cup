import { NextRequest, NextResponse } from "next/server";

import { tournamentReleaseSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const parsed = tournamentReleaseSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { error } = await supabase.schema("api").rpc("admin_release_tournament_results", {
    p_tournament_id: parsed.data.tournamentId,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ ok: true });
}
