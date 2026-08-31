import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { blueprintSlotConfigSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

const paramSchema = z.object({
  tournamentId: z.uuid(),
});

export async function GET(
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

  const { data, error } = await supabase.schema("api").rpc("admin_get_tournament_blueprint", {
    p_tournament_id: paramParsed.data.tournamentId,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ blueprint: data }, { headers: { "cache-control": "no-store" } });
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ tournamentId: string }> },
) {
  const { tournamentId } = await context.params;
  const paramParsed = paramSchema.safeParse({ tournamentId });
  if (!paramParsed.success) return invalidRequest(paramParsed.error);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = blueprintSlotConfigSchema.safeParse(body);
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formattedSlots = parsed.data.slots.map((s) => ({
    slot_number: s.slotNumber,
    equivalence_group_id: s.equivalenceGroupId,
    time_limit_seconds: s.timeLimitSeconds,
  }));

  const { data, error } = await supabase.schema("api").rpc("admin_configure_blueprint_slots", {
    p_tournament_id: paramParsed.data.tournamentId,
    p_slots: formattedSlots,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ success: Boolean(data) });
}
