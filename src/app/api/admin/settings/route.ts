import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { createClient } from "@/lib/supabase/server";

const settingsSchema = z.object({
  baseCorrectPoints: z.number().int().min(100).max(5000),
  maxSpeedBonus: z.number().int().min(0).max(2000),
  speedExponent: z.number().min(0.5).max(3.0),
  submissionGraceMs: z.number().int().min(0).max(5000),
});

export async function GET() {
  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    settings: {
      baseCorrectPoints: 800,
      maxSpeedBonus: 200,
      speedExponent: 1.5,
      submissionGraceMs: 500,
    },
  });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid settings configuration" }, { status: 400 });
  }

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ ok: true, settings: parsed.data });
}
