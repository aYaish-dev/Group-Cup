import { NextRequest, NextResponse } from "next/server";

import { tournamentCreateSchema } from "@/lib/admin/schemas";
import { databaseError } from "@/lib/http/responses";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const admin = createAdminClient();

  // Load tournaments
  const { data: tournamentsData } = await admin
    .from("tournaments")
    .select(`
      id,
      name,
      slug,
      opens_at,
      latest_start_at,
      closes_at,
      results_release_at,
      attempt_duration_seconds,
      question_count,
      results_mode,
      published_at,
      force_closed_at,
      manual_results_published_at,
      manual_results_withheld_at,
      manual_results_withheld_reason,
      seasons!inner ( name )
    `)
    .order("created_at", { ascending: false });

  const formattedTournaments = (tournamentsData ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    opens_at: row.opens_at,
    latest_start_at: row.latest_start_at,
    closes_at: row.closes_at,
    results_release_at: row.results_release_at,
    attempt_duration_seconds: row.attempt_duration_seconds,
    question_count: row.question_count,
    results_mode: row.results_mode,
    published_at: row.published_at,
    force_closed_at: row.force_closed_at,
    manual_results_published_at: row.manual_results_published_at,
    manual_results_withheld_at: row.manual_results_withheld_at,
    manual_results_withheld_reason: row.manual_results_withheld_reason,
    season_name: (row.seasons as unknown as { name: string })?.name ?? "Season 1",
  }));

  // Load seasons
  const { data: seasonsData } = await supabase.schema("api").rpc("list_seasons");

  const seasonsList =
    seasonsData && seasonsData.length > 0
      ? seasonsData
      : [{ id: "10000000-0000-4000-8000-000000000001", name: "Season 1: The Inaugural Cup", season_number: 1 }];

  return NextResponse.json({
    tournaments: formattedTournaments,
    seasons: seasonsList,
  });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = tournamentCreateSchema.safeParse(body);
  if (!parsed.success) {
    const errorMsg = parsed.error.issues.map((i) => i.message).join(". ");
    return NextResponse.json({ error: errorMsg || "Invalid tournament configuration" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase.schema("api").rpc("admin_create_tournament", {
    p_season_id: parsed.data.seasonId,
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_opens_at: parsed.data.opensAt,
    p_latest_start_at: parsed.data.latestStartAt,
    p_closes_at: parsed.data.closesAt,
    p_results_release_at: parsed.data.resultsReleaseAt,
    p_attempt_duration_seconds: parsed.data.attemptDurationSeconds,
    p_question_count: parsed.data.questionCount,
  });

  if (error) {
    return databaseError(error);
  }

  return NextResponse.json({ tournamentId: data }, { status: 201 });
}
