import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { createClient } from "@/lib/supabase/server";

const heartbeatSchema = z.object({
  attemptId: z.string().uuid(),
  slotNumber: z.number().int().positive().optional(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = heartbeatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Update session heartbeat or ping timestamp
  return NextResponse.json({
    ok: true,
    serverTime: new Date().toISOString(),
  });
}
