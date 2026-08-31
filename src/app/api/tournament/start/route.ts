import { NextRequest, NextResponse } from "next/server";

import { tournamentStartSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const parsed = tournamentStartSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabase.schema("api").rpc("start_tournament_attempt", {
    p_tournament_id: parsed.data.tournamentId,
  });
  if (error) return databaseError(error);
  const attempt = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ attempt }, { status: 201 });
}
