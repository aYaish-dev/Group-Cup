import assert from "node:assert/strict";
import test from "node:test";

import {
  disqualifyAttemptSchema,
  telemetryEventSchema,
} from "../src/lib/admin/schemas.ts";

test("multi-player tournament simulation: scoring, speed bonus curve & tie-breakers", () => {
  // Test speed bonus exponential curve formula
  const basePoints = 800;
  const maxSpeedBonus = 200;
  const speedExponent = 1.5;
  const expectedSeconds = 15;

  function calculatePoints(isCorrect: boolean, responseMs: number, limitSeconds: number = expectedSeconds) {
    if (!isCorrect) return 0;
    const limitMs = limitSeconds * 1000;
    const clampedMs = Math.min(responseMs, limitMs);
    const speedRatio = Math.max(0, 1 - clampedMs / limitMs);
    const bonus = Math.round(maxSpeedBonus * Math.pow(speedRatio, speedExponent));
    return basePoints + bonus;
  }

  // 1. Fast answer (2s out of 15s) vs Slow answer (12s out of 15s)
  const fastScore = calculatePoints(true, 2000);
  const slowScore = calculatePoints(true, 12000);
  const incorrectScore = calculatePoints(false, 1000);

  assert.ok(fastScore > 900, "Fast answer receives significant speed bonus");
  assert.ok(slowScore >= 800 && slowScore < fastScore, "Slow answer receives minimal bonus");
  assert.equal(incorrectScore, 0, "Incorrect answer receives 0 points");

  // 2. Simulate 4 Concurrent Competitors
  const competitors = [
    {
      userId: "u1",
      name: "ShadowSniper",
      answers: [
        { isCorrect: true, responseMs: 2000 },
        { isCorrect: true, responseMs: 2500 },
        { isCorrect: true, responseMs: 1800 },
      ],
      startedAt: 1000,
    },
    {
      userId: "u2",
      name: "FrostKing",
      answers: [
        { isCorrect: true, responseMs: 2100 },
        { isCorrect: true, responseMs: 2400 },
        { isCorrect: false, responseMs: 3000 },
      ],
      startedAt: 1010,
    },
    {
      userId: "u3",
      name: "Ahmad",
      answers: [
        { isCorrect: true, responseMs: 8000 },
        { isCorrect: true, responseMs: 9000 },
        { isCorrect: false, responseMs: 7000 },
      ],
      startedAt: 1020,
    },
    {
      userId: "u4",
      name: "CheaterBot",
      answers: [
        { isCorrect: true, responseMs: 200 },
        { isCorrect: true, responseMs: 150 },
        { isCorrect: true, responseMs: 180 },
      ],
      startedAt: 1030,
      infractions: ["VISIBILITY_HIDDEN", "DEVTOOLS_OPENED", "FULLSCREEN_EXIT"],
      isDisqualified: true,
    },
  ];

  // Compute stats for each competitor
  const computed = competitors.map((c) => {
    let totalScore = 0;
    let correctCount = 0;
    let totalCorrectTimeMs = 0;

    for (const a of c.answers) {
      const pts = calculatePoints(a.isCorrect, a.responseMs);
      totalScore += pts;
      if (a.isCorrect) {
        correctCount += 1;
        totalCorrectTimeMs += a.responseMs;
      }
    }

    return {
      userId: c.userId,
      name: c.name,
      totalScore,
      correctCount,
      totalCorrectTimeMs,
      startedAt: c.startedAt,
      isDisqualified: c.isDisqualified ?? false,
    };
  });

  // Sort according to official ranking rules:
  // Non-disqualified first, score desc, correct desc, correct_time_ms asc, started_at asc
  const ranked = computed
    .filter((c) => !c.isDisqualified)
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
      if (a.totalCorrectTimeMs !== b.totalCorrectTimeMs) return a.totalCorrectTimeMs - b.totalCorrectTimeMs;
      return a.startedAt - b.startedAt;
    });

  assert.equal(ranked[0].name, "ShadowSniper", "ShadowSniper finishes #1 Champion (100% correct, fast)");
  assert.equal(ranked[1].name, "FrostKing", "FrostKing finishes #2 (2/3 correct, fast)");
  assert.equal(ranked[2].name, "Ahmad", "Ahmad finishes #3 (2/3 correct, slower speed)");
  assert.ok(ranked[1].totalScore > ranked[2].totalScore, "FrostKing beats Ahmad on speed bonus with same accuracy");

  // 3. Telemetry Infraction Validation
  const validTelemetry = telemetryEventSchema.safeParse({
    eventType: "DEVTOOLS_OPENED",
    slotNumber: 1,
    metadata: { key: "F12" },
  });
  assert.equal(validTelemetry.success, true);

  const disqualifyValidation = disqualifyAttemptSchema.safeParse({
    attemptId: "20000000-0000-4000-8000-000000000099",
    reason: "Devtools opened during live slot",
  });
  assert.equal(disqualifyValidation.success, true);
});

test("season championship point aggregation and trophy unlocking simulation", () => {
  // Simulate tournament rounds accumulated for player
  const playerStats = {
    userId: "u1",
    displayName: "ShadowSniper",
    tournamentsPlayed: 3,
    tournamentsWon: 2,
    podiumFinishes: 3,
    totalQuestions: 15,
    correctCount: 14,
    avgSpeedMs: 2500,
    hasPerfectTournament: true,
  };

  const accuracyRate = (playerStats.correctCount / playerStats.totalQuestions) * 100;

  // Evaluate badge unlocks
  const badges = [
    { id: "FIRST_STEP", unlocked: playerStats.tournamentsPlayed >= 1 },
    { id: "CHAMPION", unlocked: playerStats.tournamentsWon >= 1 },
    { id: "PODIUM_REGULAR", unlocked: playerStats.podiumFinishes >= 2 },
    { id: "SHARPSHOOTER", unlocked: playerStats.totalQuestions >= 5 && accuracyRate >= 80.0 },
    { id: "SPEED_DEMON", unlocked: playerStats.avgSpeedMs < 4000 },
    { id: "PERFECTIONIST", unlocked: playerStats.hasPerfectTournament },
    { id: "VETERAN", unlocked: playerStats.tournamentsPlayed >= 3 },
  ];

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  assert.equal(unlockedCount, 7, "All 7 achievement trophies unlocked by top competitor");
});
