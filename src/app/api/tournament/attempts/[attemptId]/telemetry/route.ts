import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { telemetryEventSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

const attemptParamSchema = z.object({
  attemptId: z.uuid(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ attemptId: string }> },
) {
  const { attemptId } = await context.params;
  const paramParsed = attemptParamSchema.safeParse({ attemptId });
  if (!paramParsed.success) return invalidRequest(paramParsed.error);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = telemetryEventSchema.safeParse(body);
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("record_gameplay_telemetry", {
    p_attempt_id: paramParsed.data.attemptId,
    p_event_type: parsed.data.eventType,
    p_slot_number: parsed.data.slotNumber ?? null,
    p_metadata: parsed.data.metadata ?? {},
  });

  if (error) return databaseError(error);
  return NextResponse.json({ recorded: Boolean(data) });
}
