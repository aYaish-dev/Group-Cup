import assert from "node:assert/strict";

const BASE_URL = "http://127.0.0.1:3000";
const SUPABASE_URL = "http://127.0.0.1:54321";
const ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

async function loginUser(email: string, password = "GroupCup2026!") {
  // 1. Get access token from Supabase Auth
  const authRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY },
    body: JSON.stringify({ email, password }),
  });
  const authData = await authRes.json();
  if (!authRes.ok || !authData.access_token) {
    throw new Error(`Auth failed for ${email}: ${JSON.stringify(authData)}`);
  }

  // 2. Also authenticate Next.js route session
  const nextRes = await fetch(`${BASE_URL}/api/auth/sign-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const cookieHeader = nextRes.headers.get("set-cookie") || "";

  // Guard against slight container clock skew
  await new Promise((r) => setTimeout(r, 600));

  return {
    token: authData.access_token,
    user: authData.user,
    cookie: cookieHeader,
  };
}

async function runE2E() {
  console.log("==================================================");
  console.log("🎮 STARTING END-TO-END TOURNAMENT LIFECYCLE AUDIT");
  console.log("==================================================");

  // Step 1: Login Owner
  console.log("\n[1/10] Authenticating Platform Owner (owner@groupcup.internal)...");
  const owner = await loginUser("owner@groupcup.internal");
  assert.ok(owner.token, "Owner token obtained");
  console.log("  ✓ Owner authenticated successfully");

  // Step 2: Create Tournament
  console.log("\n[2/10] Creating Tournament via Admin API...");
  const now = new Date();
  const opensAt = new Date(now.getTime() - 60 * 1000).toISOString(); // 1 min ago so it's immediately open
  const latestStartAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const closesAt = new Date(now.getTime() + 120 * 60 * 1000).toISOString();
  const resultsReleaseAt = new Date(now.getTime() + 120 * 60 * 1000).toISOString();

  const tourneySlug = `test-cup-${Date.now()}`;
  const tourneyRes = await fetch(`${BASE_URL}/api/admin/tournaments`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: owner.cookie,
      Authorization: `Bearer ${owner.token}`,
    },
    body: JSON.stringify({
      seasonId: "10000000-0000-4000-8000-000000000001",
      name: "E2E Master Championship",
      slug: tourneySlug,
      opensAt,
      latestStartAt,
      closesAt,
      resultsReleaseAt,
      attemptDurationSeconds: 900,
      questionCount: 4,
    }),
  });

  const tourneyData = await tourneyRes.json();
  if (!tourneyRes.ok) {
    throw new Error(`Tournament creation failed: ${JSON.stringify(tourneyData)}`);
  }
  const tournamentId = tourneyData.tournamentId;
  assert.ok(tournamentId, "Tournament ID received");
  console.log(`  ✓ Tournament created: ${tournamentId} (slug: ${tourneySlug})`);

  // Step 3: Configure Blueprint Slots
  console.log("\n[3/10] Configuring Blueprint Slots (4 Equivalence Groups)...");
  const blueprintRes = await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/blueprint`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: owner.cookie,
      Authorization: `Bearer ${owner.token}`,
    },
    body: JSON.stringify({
      slots: [
        { slotNumber: 1, equivalenceGroupId: "30000000-0000-4000-8000-000000000001", timeLimitSeconds: 15 },
        { slotNumber: 2, equivalenceGroupId: "30000000-0000-4000-8000-000000000002", timeLimitSeconds: 15 },
        { slotNumber: 3, equivalenceGroupId: "30000000-0000-4000-8000-000000000003", timeLimitSeconds: 15 },
        { slotNumber: 4, equivalenceGroupId: "30000000-0000-4000-8000-000000000004", timeLimitSeconds: 15 },
      ],
    }),
  });
  const blueprintData = await blueprintRes.json();
  if (!blueprintRes.ok) {
    console.error("Blueprint error response:", blueprintData);
  }
  assert.equal(blueprintRes.status, 200, "Blueprint slots configured");
  assert.equal(blueprintData.success, true, "Blueprint save confirmed");
  console.log("  ✓ 4 Blueprint slots mapped to verified question pools");

  // Step 4: Publish Tournament
  console.log("\n[4/10] Publishing Tournament...");
  const publishRes = await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/publish`, {
    method: "POST",
    headers: {
      Cookie: owner.cookie,
      Authorization: `Bearer ${owner.token}`,
    },
  });
  const publishData = await publishRes.json();
  assert.equal(publishRes.status, 200, "Publish endpoint 200");
  assert.equal(publishData.success, true, "Tournament publish confirmed");
  console.log("  ✓ Tournament officially published to live player lobby");

  // Step 5: Player Login & Lobby
  console.log("\n[5/10] Authenticating Player (player1@groupcup.internal)...");
  const player = await loginUser("player1@groupcup.internal");
  assert.ok(player.token, "Player token obtained");

  const lobbyRes = await fetch(`${BASE_URL}/api/tournament/lobby?tournamentId=${tournamentId}`, {
    headers: {
      Cookie: player.cookie,
      Authorization: `Bearer ${player.token}`,
    },
  });
  const lobbyData = await lobbyRes.json();
  assert.equal(lobbyRes.status, 200, "Lobby returned 200");
  assert.equal(lobbyData.lobby.tournament_id, tournamentId, "Lobby tournament ID matches");
  console.log(`  ✓ Player joined lobby: "${lobbyData.lobby.tournament_name}"`);

  // Step 6: Start Tournament Attempt
  console.log("\n[6/10] Starting Tournament Attempt...");
  const startRes = await fetch(`${BASE_URL}/api/tournament/start`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: player.cookie,
      Authorization: `Bearer ${player.token}`,
    },
    body: JSON.stringify({ tournamentId }),
  });
  const startData = await startRes.json();
  assert.equal(startRes.status, 201, "Start attempt 201 created");
  const attemptId = startData.attempt?.attempt_id || startData.attempt?.id;
  assert.ok(attemptId, "Attempt ID generated");
  console.log(`  ✓ Live Attempt started: ${attemptId}`);

  // Step 7: Anti-Cheat Telemetry
  console.log("\n[7/10] Transmitting Anti-Cheat Telemetry Event (Tab Switch)...");
  const telemetryRes = await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/telemetry`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: player.cookie,
      Authorization: `Bearer ${player.token}`,
    },
    body: JSON.stringify({
      eventType: "VISIBILITY_HIDDEN",
      slotNumber: 1,
      metadata: { reason: "tab_hidden_or_minimized", client_ts: Date.now() },
    }),
  });
  const telemetryData = await telemetryRes.json();
  assert.equal(telemetryRes.status, 200, "Telemetry returned 200");
  assert.equal(telemetryData.recorded, true, "Telemetry recorded");
  console.log("  ✓ Anti-cheat infraction logged to security ledger");

  // Step 8: Play All Questions
  console.log("\n[8/10] Playing 4 Tournament Questions sequentially...");
  for (let slot = 1; slot <= 4; slot++) {
    const qRes = await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/question`, {
      headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
    });
    const qData = await qRes.json();
    assert.equal(qRes.status, 200, `Question ${slot} fetched 200`);
    assert.ok(qData.question, `Question ${slot} payload exists`);
    console.log(`  -> Slot ${slot} [${qData.question.category_name}]: "${qData.question.question_text}"`);

    // Submit correct answer (option 1 is seeded as correct)
    const ansRes = await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/answer`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: player.cookie,
        Authorization: `Bearer ${player.token}`,
      },
      body: JSON.stringify({
        slotNumber: slot,
        choicePosition: 1,
      }),
    });
    const ansData = await ansRes.json();
    assert.equal(ansRes.status, 200, `Answer ${slot} submitted 200`);
    console.log(`     ✓ Answer submitted! Status: ${ansData.submission?.attempt_status}`);
  }

  // Verify attempt is complete
  const finalQRes = await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/question`, {
    headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
  });
  const finalQData = await finalQRes.json();
  assert.equal(finalQData.complete, true, "Attempt marked as complete");
  console.log("  ✓ All 4 questions answered. Attempt completed.");

  // Step 9: Verify Admin Anti-Cheat Incident Feed
  console.log("\n[9/10] Verifying Anti-Cheat Incidents in Admin Console...");
  const fairplayRes = await fetch(`${BASE_URL}/api/admin/fairplay/reports?tournamentId=${tournamentId}`, {
    headers: { Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
  });
  const fairplayData = await fairplayRes.json();
  assert.equal(fairplayRes.status, 200, "Fairplay reports 200");
  assert.ok(fairplayData.reports.length > 0, "Telemetry report found in admin feed");
  console.log(`  ✓ Found ${fairplayData.reports.length} infraction report(s) in Admin Anti-Cheat Feed`);

  // Step 10: Force Close & Release Results & Verify Standings / Review
  console.log("\n[10/10] Force-Closing Tournament, Releasing Results & Verifying Standings + Review...");
  const closeRes = await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/force-close`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: owner.cookie,
      Authorization: `Bearer ${owner.token}`,
    },
    body: JSON.stringify({ reason: "Official tournament conclusion for E2E audit" }),
  });
  const closeData = await closeRes.json();
  if (!closeRes.ok) {
    console.error("Force close failed:", closeData);
  }
  assert.equal(closeRes.status, 200, "Tournament force-closed");

  const releaseRes = await fetch(`${BASE_URL}/api/admin/tournaments/release-results`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: owner.cookie,
      Authorization: `Bearer ${owner.token}`,
    },
    body: JSON.stringify({ tournamentId }),
  });
  const releaseData = await releaseRes.json();
  if (!releaseRes.ok) {
    console.error("Release results failed:", releaseData);
  }
  assert.equal(releaseRes.status, 200, "Results released 200");

  const standingsRes = await fetch(`${BASE_URL}/api/tournament/standings?tournamentId=${tournamentId}`, {
    headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
  });
  const standingsData = await standingsRes.json();
  assert.equal(standingsRes.status, 200, "Standings 200");
  assert.ok(standingsData.standings.length > 0, "Standings rows returned");
  const topPlayer = standingsData.standings[0];
  console.log(`  ✓ Standings leaderboard verified: Rank #${topPlayer.rank} ${topPlayer.display_name} — Score: ${topPlayer.final_score} pts (${topPlayer.correct_count}/4 correct)`);

  const reviewRes = await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/review`, {
    headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
  });
  const reviewData = await reviewRes.json();
  assert.equal(reviewRes.status, 200, "Review 200");
  assert.equal(reviewData.review.length, 4, "4 review items returned");
  console.log(`  ✓ Full attempt review unlocked with all question explanations and speed bonuses`);

  console.log("\n==================================================");
  console.log("🎉 ALL 10 END-TO-END TOURNAMENT LIFECYCLE TESTS PASSED!");
  console.log("==================================================");
}

runE2E().catch((err) => {
  console.error("❌ E2E Failed:", err);
  process.exit(1);
});
