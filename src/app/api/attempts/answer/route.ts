import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

const answerPayloadSchema = z.object({
  attemptId: z.string().uuid(),
  slotNumber: z.number().int().positive(),
  choicePosition: z.number().int().min(1).max(4),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = answerPayloadSchema.safeParse(body);
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase.schema("api").rpc("submit_current_answer", {
    p_attempt_id: parsed.data.attemptId,
    p_slot_number: parsed.data.slotNumber,
    p_choice_position: parsed.data.choicePosition,
  });

  if (error) return databaseError(error);
  const submission = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ submission });
}
