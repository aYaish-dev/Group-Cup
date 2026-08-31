import { NextResponse } from "next/server";

import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { databaseError } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("get_player_profile", {
    p_user_id: null,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ profile: data }, { headers: { "cache-control": "no-store" } });
}
