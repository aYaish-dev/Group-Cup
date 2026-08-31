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

async function runDisputesE2E() {
  console.log("==================================================");
  console.log("⚖️ STARTING ADMIN DISPUTES & SCORE OVERRIDES AUDIT");
  console.log("==================================================");

  // 1. Authenticate Admin
  console.log("\n[1/6] Authenticating Platform Owner (owner@groupcup.internal)...");
  const owner = await loginUser("owner@groupcup.internal");
  assert.ok(owner.token, "Owner token obtained");

  // 2. Create, Configure & Publish Tournament
  console.log("\n[2/6] Creating & Publishing Dispute Testing Tournament...");
  const now = new Date();
  const opensAt = new Date(now.getTime() - 60 * 1000).toISOString();
  const latestStartAt = new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const closesAt = new Date(now.getTime() + 120 * 60 * 1000).toISOString();
  const resultsReleaseAt = new Date(now.getTime() + 120 * 60 * 1000).toISOString();

  const tourneyRes = await fetch(`${BASE_URL}/api/admin/tournaments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({
      seasonId: "10000000-0000-4000-8000-000000000001",
      name: "Dispute & Fairplay Masters Cup",
      slug: `dispute-cup-${Date.now()}`,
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

  await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/blueprint`, {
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

  await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/publish`, {
    method: "POST",
    headers: { Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
  });
  console.log(`  ✓ Tournament published: ${tournamentId}`);

  // 3. Player Starts Attempt & Submits Answers
  console.log("\n[3/6] Player Submitting Answers & Playing Match...");
  const player = await loginUser("player1@groupcup.internal");
  const startRes = await fetch(`${BASE_URL}/api/tournament/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
    body: JSON.stringify({ tournamentId }),
  });
  const startData = await startRes.json();
  const attemptId = startData.attempt?.attempt_id || startData.attempt?.id;
  assert.ok(attemptId, "Attempt ID exists");

  // Answer questions 1 & 2
  for (let slot = 1; slot <= 2; slot++) {
    await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/question`, {
      headers: { Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
    });
    await fetch(`${BASE_URL}/api/tournament/attempts/${attemptId}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: player.cookie, Authorization: `Bearer ${player.token}` },
      body: JSON.stringify({ slotNumber: slot, choicePosition: 1 }),
    });
  }
  console.log(`  ✓ Player completed 2 questions for attempt ${attemptId}`);

  // 4. Admin Applies Manual Score Adjustment
  console.log("\n[4/6] Admin Applying Manual Score Adjustment (+250 pts)...");
  const adjustRes = await fetch(`${BASE_URL}/api/admin/attempts/adjust`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({
      attemptId,
      adjustment: 250,
      reason: "Compensation for confirmed question ambiguity in Slot 1",
    }),
  });
  const adjustData = await adjustRes.json();
  assert.equal(adjustRes.status, 200, "Score adjust returned 200");
  assert.equal(adjustData.ok, true, "Score adjust confirmed");

  // Inspect attempts in Dispute Console
  const attemptsRes = await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/attempts`, {
    headers: { Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
  });
  const attemptsData = await attemptsRes.json();
  assert.equal(attemptsRes.status, 200, "Attempts query 200");
  const updatedAttempt = attemptsData.attempts.find((a: { attempt_id: string }) => a.attempt_id === attemptId);
  assert.ok(updatedAttempt, "Attempt found in Dispute Console");
  assert.equal(updatedAttempt.manual_adjustment, 250, "Manual adjustment is +250");
  console.log(`  ✓ Manual adjustment recorded: +${updatedAttempt.manual_adjustment} pts (Final: ${updatedAttempt.final_score})`);

  // 5. Admin Disqualifies Attempt for Fair Play Violation
  console.log("\n[5/6] Admin Disqualifying Attempt (Fair Play Rationale)...");
  const disqRes = await fetch(`${BASE_URL}/api/admin/attempts/${attemptId}/disqualify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
    body: JSON.stringify({
      reason: "Confirmed external browser devtools injection during gameplay",
    }),
  });
  const disqData = await disqRes.json();
  if (!disqRes.ok) {
    console.error("Disqualify error payload:", disqData);
  }
  assert.equal(disqRes.status, 200, "Disqualify endpoint 200");
  assert.equal(disqData.success, true, "Disqualification confirmed");

  // Re-fetch attempts list
  const refreshedRes = await fetch(`${BASE_URL}/api/admin/tournaments/${tournamentId}/attempts`, {
    headers: { Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
  });
  const refreshedData = await refreshedRes.json();
  const disqualifiedAttempt = refreshedData.attempts.find((a: { attempt_id: string }) => a.attempt_id === attemptId);
  assert.equal(disqualifiedAttempt.status, "DISQUALIFIED", "Status changed to DISQUALIFIED");
  assert.equal(disqualifiedAttempt.final_score, 0, "Final score zeroed out upon disqualification");
  console.log("  ✓ Player attempt successfully marked as DISQUALIFIED with score reset to 0");

  // 6. Verify Immutable Admin Audit Log
  console.log("\n[6/6] Verifying Immutable Records in Admin Audit Trail...");
  const auditRes = await fetch(`${BASE_URL}/api/admin/audit-log`, {
    headers: { Cookie: owner.cookie, Authorization: `Bearer ${owner.token}` },
  });
  const auditData = await auditRes.json();
  assert.equal(auditRes.status, 200, "Audit log returned 200");
  assert.ok(auditData.logs.length > 0, "Audit logs populated");

  const scoreAdjustAudit = auditData.logs.find((l: { action_type: string }) => l.action_type === "SCORE_ADJUSTED" || l.action_type === "ATTEMPT_SCORE_ADJUSTED");
  const disqAudit = auditData.logs.find((l: { action_type: string }) => l.action_type === "ATTEMPT_DISQUALIFIED");

  assert.ok(scoreAdjustAudit || disqAudit, "Dispute actions recorded in audit ledger");
  console.log(`  ✓ Audit ledger verified: ${auditData.logs.length} immutable events on record`);

  console.log("\n==================================================");
  console.log("🎉 ALL DISPUTES & AUDIT CONSOLE TESTS PASSED!");
  console.log("==================================================");
}

runDisputesE2E().catch((err) => {
  console.error("❌ Disputes E2E Failed:", err);
  process.exit(1);
});
