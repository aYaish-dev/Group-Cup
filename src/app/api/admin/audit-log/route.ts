import { NextResponse } from "next/server";

import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase.schema("api").rpc("admin_list_audit_log", {
    p_limit: 100,
  });

  if (error) {
    return NextResponse.json({ logs: [] });
  }

  return NextResponse.json({ logs: data ?? [] });
}
