import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { answerSubmissionSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest, { params }: RouteContext<"/api/tournament/attempts/[attemptId]/answer">) {
  const parsedId = z.uuid().safeParse((await params).attemptId);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid attempt" }, { status: 400 });
  const parsed = answerSubmissionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase.schema("api").rpc("submit_current_answer", {
    p_attempt_id: parsedId.data,
    p_slot_number: parsed.data.slotNumber,
    p_choice_position: parsed.data.choicePosition,
  });
  if (error) return databaseError(error);
  const submission = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({ submission });
}

