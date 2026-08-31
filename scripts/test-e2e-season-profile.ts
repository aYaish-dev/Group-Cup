import assert from "node:assert/strict";

const BASE_URL = "http://127.0.0.1:3000";
const SUPABASE_URL = "http://127.0.0.1:54321";
const ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

async function loginUser(email: string, password = "GroupCup2026!") {
  const authRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY },
    body: JSON.stringify({ email, password }),
  });
  const authData = await authRes.json();
  if (!authRes.ok || !authData.access_token) {
    throw new Error(`Auth failed for ${email}: ${JSON.stringify(authData)}`);
  }

  const nextRes = await fetch(`${BASE_URL}/api/auth/sign-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookieHeader = nextRes.headers.get("set-cookie") || "";

  // Grace buffer for container clock synchronization
  await new Promise((r) => setTimeout(r, 600));

  return {
    token: authData.access_token,
    user: authData.user,
    cookie: cookieHeader,
  };
}

async function runSeasonProfileE2E() {
  console.log("==================================================");
  console.log("🏅 STARTING SEASON STANDINGS & PROFILE AUDIT");
  console.log("==================================================");

  // 1. Authenticate Admin
  console.log("\n[1/5] Authenticating Platform Owner...");
  const owner = await loginUser("owner@groupcup.internal");
  assert.ok(owner.token, "Owner token obtained");

  // 2. Create, Configure & Publish Season Tournament
  console.log("\n[2/5] Creating & Publishing Season 1 Championship Cup...");
  const now = new Date();
  const opensAt = new Date(now.getTime() - 60 * 1000).toISOString();
  const latestStartAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const closesAt = new Date(now.getTime() + 120 * 60 * 1000).toISOString();
  const resultsReleaseAt = new Date(now.getTime() + 120 * 60 * 1000).toISOString();

  const tourneyRes = await fetch(`${BASE_URL}/api/admin/tournaments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: owner.cookie,
      Authorization: `Bearer ${owner.token}`,
    },
    body: JSON.stringify({
      seasonId: "10000000-0000-4000-8000-000000000001",
      name: "Season 1 Grand Championship",
      slug: `season-cup-${Date.now()}`,
      opensAt,
      latestStartAt,
      closesAt,
      resultsReleaseAt,
      attemptDurationSeconds: 600,
      questionCount: 4,
    }),
  });
  const tourneyData = await tourneyRes.json();
  assert.equal(tourneyRes.status, 201, "Tournament created");
  const tournamentId = tourneyData.tournamentId;

  // Blueprint configuration
  const bpRes = await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/blueprint`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({
      slots: [
        { slotNumber: 1, equivalenceGroupId: "30000000-0000-4000-8000-000000000001", timeLimitSeconds: 15 },
        { slotNumber: 2, equivalenceGroupId: "30000000-0000-4000-8000-000000000002", timeLimitSeconds: 15 },
        { slotNumber: 3, equivalenceGroupId: "30000000-0000-4000-8000-000000000003", timeLimitSeconds: 15 },
        { slotNumber: 4, equivalenceGroupId: "30000000-0000-4000-8000-000000000004", timeLimitSeconds: 15 },
      ],
    }),
  });
  assert.equal(bpRes.status, 200, "Blueprint saved");

  // Publish
  const pubRes = await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/publish`, {
    method: "POST",
    headers: { Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
  });
  assert.equal(pubRes.status, 200, "Published");
  console.log(`  ✓ Season tournament published: ${tournamentId}`);

  // 3. Player Plays & Finishes Tournament
  console.log("\n[3/5] Player 1 Playing & Completing Tournament...");
  const player = await loginUser("player1@groupcup.internal");
  const startRes = await fetch(`${BASE_URL}/api/tournament/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
    body: JSON.stringify({ tournamentId }),
  });
  const startData = await startRes.json();
  const attemptId = startData.attempt?.attempt_id || startData.attempt?.id;
  assert.ok(attemptId, "Attempt created");

  for (let slot = 1; slot <= 4; slot++) {
    await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/question`, {
      headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
    });
    await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
      body: JSON.stringify({ slotNumber: slot, choicePosition: 1 }),
    });
  }

  // Force close & release results
  await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/force-close`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({ reason: "Season tournament conclusion" }),
  });
  await fetch(`${BASE_URL}/api/admin/tournaments/release-results`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({ tournamentId }),
  });
  console.log("  ✓ Attempt completed & results officially released");

  // 4. Verify Season Standings Leaderboard
  console.log("\n[4/5] Auditing Season 1 Standings & Cumulative Rankings...");
  const seasonRes = await fetch(`${BASE_URL}/api/season/standings`, {
    headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
  });
  const seasonData = await seasonRes.json();
  assert.equal(seasonRes.status, 200, "Season standings returned 200");
  assert.ok(seasonData.standings.length > 0, "Season standings list is populated");

  const rank1 = seasonData.standings[0];
  console.log(`  ✓ Season Leaderboard: Rank #${rank1.rank} ${rank1.display_name}`);
  console.log(`     - Total Points: ${rank1.total_points}`);
  console.log(`     - Tournaments Played: ${rank1.tournaments_played} (Won: ${rank1.tournaments_won})`);
  console.log(`     - Correct Answers: ${rank1.correct_count}/${rank1.total_questions} (${rank1.accuracy_percentage}%)`);
  assert.equal(rank1.rank, 1, "Leaderboard leader has rank 1");
  assert.ok(rank1.total_points > 0, "Points accumulated in season");

  // 5. Verify Player Career Profile & Trophies Cabinet
  console.log("\n[5/5] Auditing Player Profile, Career Metrics & Achievement Trophies...");
  const profileRes = await fetch(`${BASE_URL}/api/profile`, {
    headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
  });
  const profilePayload = await profileRes.json();
  assert.equal(profileRes.status, 200, "Profile returned 200");
  const data = profilePayload.profile;
  assert.ok(data.profile, "Profile data exists");
  assert.ok(data.career_stats, "Career stats exists");
  assert.ok(data.badges, "Badges array exists");
  assert.ok(data.tournament_history, "Tournament history exists");

  console.log(`  ✓ Profile: ${data.profile.display_name} (${data.profile.role})`);
  console.log(`  ✓ Career Stats: Rank #${data.career_stats.global_rank} | Points: ${data.career_stats.total_points} | Win Rate: ${data.career_stats.win_rate}%`);

  // Check achievement trophies
  const unlockedBadges = data.badges.filter((b: { unlocked: boolean }) => b.unlocked);
  console.log(`  ✓ Trophies Unlocked: ${unlockedBadges.length} / ${data.badges.length}`);
  for (const b of unlockedBadges) {
    console.log(`     🏆 ${b.name} (${b.description})`);
  }
  const firstStep = data.badges.find((b: { id: string }) => b.id === "FIRST_STEP");
  assert.ok(firstStep?.unlocked, "'First Step' trophy should be unlocked");

  // Verify tournament history entry
  assert.ok(data.tournament_history.length > 0, "Tournament history recorded");
  const recentTournament = data.tournament_history[0];
  assert.equal(recentTournament.results_released, true, "Tournament history shows released results");
  console.log(`  ✓ History log: "${recentTournament.tournament_name}" — Rank #${recentTournament.rank}, Score: ${recentTournament.final_score}`);

  console.log("\n==================================================");
  console.log("🎉 ALL SEASON STANDINGS & PROFILE AUDIT TESTS PASSED!");
  console.log("==================================================");
}

runSeasonProfileE2E().catch((err) => {
  console.error("❌ Season & Profile E2E Failed:", err);
  process.exit(1);
});
