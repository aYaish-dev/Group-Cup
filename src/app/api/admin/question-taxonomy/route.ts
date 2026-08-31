import { NextResponse } from "next/server";

import { databaseError } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data, error } = await supabase.schema("api").rpc("admin_list_question_taxonomy");
  if (error) return databaseError(error);
  return NextResponse.json(data);
}

