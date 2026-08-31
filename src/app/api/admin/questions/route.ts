import { NextRequest, NextResponse } from "next/server";

import { questionCreateSchema, questionQuerySchema } from "@/lib/admin/schemas";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const parsed = questionQuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return invalidRequest(parsed.error);

  const supabase = await createClient();
  const { data, error } = await supabase.schema("api").rpc("admin_list_questions", {
    p_search: parsed.data.search || null,
    p_category_id: parsed.data.categoryId || null,
    p_difficulty: parsed.data.difficulty || null,
    p_equivalence_group_id: parsed.data.equivalenceGroupId || null,
    p_active: parsed.data.active ?? null,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ questions: data });
}

export async function POST(request: NextRequest) {
  const parsed = questionCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidRequest(parsed.error);

  const [option1, option2, option3, option4] = parsed.data.options;
  const supabase = await createClient();
  const { data, error } = await supabase.schema("api").rpc("admin_create_question", {
    p_question_text: parsed.data.questionText,
    p_option_1: option1,
    p_option_2: option2,
    p_option_3: option3,
    p_option_4: option4,
    p_correct_option: parsed.data.correctOption,
    p_category_id: parsed.data.categoryId,
    p_difficulty: parsed.data.difficulty,
    p_equivalence_group_id: parsed.data.equivalenceGroupId,
    p_expected_seconds: parsed.data.expectedSeconds,
  });

  if (error) return databaseError(error);
  return NextResponse.json({ questionId: data }, { status: 201 });
}

