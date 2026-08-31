import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const attemptId = url.searchParams.get("attemptId");
  const parsedId = z.string().uuid().safeParse(attemptId);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid attemptId" }, { status: 400 });

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabase.schema("api").rpc("get_current_question", { p_attempt_id: parsedId.data });
  if (error) return databaseError(error);
  const question = Array.isArray(data) ? data[0] : data;
  if (!question) return NextResponse.json({ complete: true });
  return NextResponse.json({ complete: false, question }, { headers: { "cache-control": "no-store" } });
}
