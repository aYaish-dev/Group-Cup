import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { telemetryEventSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

const eventPayloadSchema = telemetryEventSchema.extend({
  attemptId: z.string().uuid(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = eventPayloadSchema.safeParse(body);
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ipAddress = request.headers.get("x-forwarded-for") || "127.0.0.1";
  const userAgent = request.headers.get("user-agent") || "unknown";

  const { data, error } = await supabase.schema("api").rpc("record_fairplay_telemetry", {
    p_attempt_id: parsed.data.attemptId,
    p_event_type: parsed.data.eventType,
    p_slot_number: parsed.data.slotNumber ?? null,
    p_metadata: parsed.data.metadata ?? {},
    p_ip_address: ipAddress,
    p_user_agent: userAgent,
  });

  if (error) return databaseError(error);
  const result = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ ok: true, telemetry: result });
}
