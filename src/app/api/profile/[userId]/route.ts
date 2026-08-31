import { NextRequest, NextResponse } from "next/server";

import { profileQuerySchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const { userId } = await context.params;
  const parsed = profileQuerySchema.safeParse({ userId });
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("get_player_profile", {
    p_user_id: parsed.data.userId,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ profile: data }, { headers: { "cache-control": "no-store" } });
}
