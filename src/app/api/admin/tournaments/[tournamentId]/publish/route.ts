import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

const paramSchema = z.object({
  tournamentId: z.uuid(),
});

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ tournamentId: string }> },
) {
  const { tournamentId } = await context.params;
  const paramParsed = paramSchema.safeParse({ tournamentId });
  if (!paramParsed.success) return invalidRequest(paramParsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("admin_publish_tournament", {
    p_tournament_id: paramParsed.data.tournamentId,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ success: true, published: data });
}
