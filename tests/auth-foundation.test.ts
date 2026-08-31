import assert from "node:assert/strict";
import test from "node:test";

import { redeemInvitationSchema, signInSchema } from "../src/lib/auth/schemas.ts";
import {
  createInvitationToken,
  hashInvitationToken,
} from "../src/lib/security/invitations.ts";

test("sign-in validation normalizes email addresses", () => {
  const parsed = signInSchema.parse({
    email: "PLAYER@Example.COM",
    password: "a-secure-password",
  });

  assert.equal(parsed.email, "player@example.com");
});

test("sign-in validation rejects short passwords", () => {
  const parsed = signInSchema.safeParse({
    email: "player@example.com",
    password: "short",
  });

  assert.equal(parsed.success, false);
});

test("invitation redemption requires a substantial token", () => {
  const parsed = redeemInvitationSchema.safeParse({
    email: "player@example.com",
    password: "a-secure-password",
    token: "tiny",
  });

  assert.equal(parsed.success, false);
});

test("invitation tokens are random URL-safe values", () => {
  const first = createInvitationToken();
  const second = createInvitationToken();

  assert.match(first, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(first, second);
});

test("invitation hashes are deterministic SHA-256 hex values", () => {
  const first = hashInvitationToken("sample-invitation-token");
  const second = hashInvitationToken("sample-invitation-token");

  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{64}$/);
});

test("score adjustment schema validates attemptId and reasonable points range", async () => {
  const { scoreAdjustmentSchema } = await import("../src/lib/admin/schemas.ts");
  const valid = scoreAdjustmentSchema.safeParse({
    attemptId: "10000000-0000-4000-8000-000000000001",
    adjustment: 150,
    reason: "Late bonus adjustment",
  });
  assert.equal(valid.success, true);

  const invalid = scoreAdjustmentSchema.safeParse({
    attemptId: "invalid-uuid",
    adjustment: 999999,
    reason: "No",
  });
  assert.equal(invalid.success, false);
});

test("season standings and profile query schemas validate UUID parameters", async () => {
  const { seasonStandingsQuerySchema, profileQuerySchema } = await import("../src/lib/admin/schemas.ts");

  const validSeason = seasonStandingsQuerySchema.safeParse({
    seasonId: "10000000-0000-4000-8000-000000000001",
  });
  assert.equal(validSeason.success, true);

  const emptySeason = seasonStandingsQuerySchema.safeParse({});
  assert.equal(emptySeason.success, true);

  const invalidSeason = seasonStandingsQuerySchema.safeParse({
    seasonId: "not-a-uuid",
  });
  assert.equal(invalidSeason.success, false);

  const validProfile = profileQuerySchema.safeParse({
    userId: "20000000-0000-4000-8000-000000000001",
  });
  assert.equal(validProfile.success, true);

  const emptyProfile = profileQuerySchema.safeParse({});
  assert.equal(emptyProfile.success, true);

  const invalidProfile = profileQuerySchema.safeParse({
    userId: "invalid-uuid",
  });
  assert.equal(invalidProfile.success, false);
});

test("fairplay and telemetry schemas validate event types and metadata", async () => {
  const { telemetryEventSchema, fairplayReportsQuerySchema } = await import("../src/lib/admin/schemas.ts");

  const validTelemetry = telemetryEventSchema.safeParse({
    eventType: "VISIBILITY_HIDDEN",
    slotNumber: 2,
    metadata: { reason: "tab_switch" },
  });
  assert.equal(validTelemetry.success, true);

  const invalidEventType = telemetryEventSchema.safeParse({
    eventType: "CHEATING_HACK",
  });
  assert.equal(invalidEventType.success, false);

  const validFairplayQuery = fairplayReportsQuerySchema.safeParse({
    tournamentId: "10000000-0000-4000-8000-000000000001",
  });
  assert.equal(validFairplayQuery.success, true);
});

test("blueprint and dispute schemas validate slots, publishing, and emergency controls", async () => {
  const {
    blueprintSlotConfigSchema,
    publishTournamentSchema,
    forceCloseTournamentSchema,
    disqualifyAttemptSchema,
    tournamentAttemptsQuerySchema,
  } = await import("../src/lib/admin/schemas.ts");

  const validSlots = blueprintSlotConfigSchema.safeParse({
    slots: [
      { slotNumber: 1, equivalenceGroupId: "10000000-0000-4000-8000-000000000001", timeLimitSeconds: 15 },
      { slotNumber: 2, equivalenceGroupId: "10000000-0000-4000-8000-000000000002", timeLimitSeconds: 20 },
    ],
  });
  assert.equal(validSlots.success, true);

  const invalidSlots = blueprintSlotConfigSchema.safeParse({
    slots: [
      { slotNumber: 0, equivalenceGroupId: "not-a-uuid", timeLimitSeconds: 1 },
    ],
  });
  assert.equal(invalidSlots.success, false);

  const validPublish = publishTournamentSchema.safeParse({
    tournamentId: "10000000-0000-4000-8000-000000000001",
  });
  assert.equal(validPublish.success, true);

  const validForceClose = forceCloseTournamentSchema.safeParse({
    tournamentId: "10000000-0000-4000-8000-000000000001",
    reason: "Emergency server maintenance",
  });
  assert.equal(validForceClose.success, true);

  const invalidForceClose = forceCloseTournamentSchema.safeParse({
    tournamentId: "10000000-0000-4000-8000-000000000001",
    reason: "No",
  });
  assert.equal(invalidForceClose.success, false);

  const validDisqualify = disqualifyAttemptSchema.safeParse({
    attemptId: "20000000-0000-4000-8000-000000000001",
    reason: "Confirmed devtools tampering",
  });
  assert.equal(validDisqualify.success, true);

  const validAttemptsQuery = tournamentAttemptsQuerySchema.safeParse({
    tournamentId: "10000000-0000-4000-8000-000000000001",
  });
  assert.equal(validAttemptsQuery.success, true);
});




