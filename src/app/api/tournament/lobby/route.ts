import { NextRequest, NextResponse } from "next/server";

import { lobbyReadySchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const tournamentId = request.nextUrl.searchParams.get("tournamentId");
  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabase.schema("api").rpc("get_tournament_lobby", {
    p_tournament_id: tournamentId || null,
  });
  if (error) return databaseError(error);
  const lobby = Array.isArray(data) ? data[0] : data;
  if (!lobby) return NextResponse.json({ error: "No available tournament" }, { status: 404 });
  return NextResponse.json({ lobby });
}

export async function POST(request: NextRequest) {
  const parsed = lobbyReadySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { error } = await supabase.schema("api").rpc("set_lobby_ready", {
    p_tournament_id: parsed.data.tournamentId,
    p_ready: parsed.data.ready,
  });
  if (error) return databaseError(error);
  return NextResponse.json({ ok: true });
}
