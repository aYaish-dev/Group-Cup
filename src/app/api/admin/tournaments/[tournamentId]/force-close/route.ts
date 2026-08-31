import { NextRequest, NextResponse } from "next/server";

import { forceCloseTournamentSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ tournamentId: string }> },
) {
  const { tournamentId } = await context.params;

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = forceCloseTournamentSchema.safeParse({
    tournamentId,
    reason: typeof body === "object" && body !== null && "reason" in body ? (body as { reason?: string }).reason : undefined,
  });
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("admin_force_close_tournament", {
    p_tournament_id: parsed.data.tournamentId,
    p_reason: parsed.data.reason,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ success: Boolean(data) });
}
