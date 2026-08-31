import { z } from "zod";

export const difficultySchema = z.enum(["EASY", "MEDIUM", "HARD", "VERY_HARD"]);

const nullableUuid = z.union([z.uuid(), z.null()]);

export const questionQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  categoryId: z.uuid().optional(),
  difficulty: difficultySchema.optional(),
  equivalenceGroupId: z.uuid().optional(),
  active: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});

export const questionCreateSchema = z.object({
  questionText: z.string().trim().min(5).max(2000),
  options: z.array(z.string().trim().min(1).max(500)).length(4).refine(
    (options) => new Set(options.map((option) => option.toLocaleLowerCase())).size === 4,
    "Options must be distinct",
  ),
  correctOption: z.number().int().min(1).max(4),
  categoryId: z.uuid(),
  difficulty: difficultySchema,
  equivalenceGroupId: nullableUuid,
  expectedSeconds: z.number().int().min(3).max(300).default(15),
});

export const tournamentCreateSchema = z
  .object({
    seasonId: z.string().uuid(),
    name: z.string().trim().min(1).max(120),
    slug: z.string().trim().min(1).max(120),
    opensAt: z.string().datetime(),
    latestStartAt: z.string().datetime(),
    closesAt: z.string().datetime(),
    resultsReleaseAt: z.string().datetime(),
    attemptDurationSeconds: z.number().int().min(60).max(86400),
    questionCount: z.number().int().min(1).max(100),
  })
  .superRefine((value, context) => {
    const opensAt = Date.parse(value.opensAt);
    const latestStartAt = Date.parse(value.latestStartAt);
    const closesAt = Date.parse(value.closesAt);
    const resultsAt = Date.parse(value.resultsReleaseAt);

    if (!(opensAt <= latestStartAt && latestStartAt <= closesAt && closesAt <= resultsAt)) {
      context.addIssue({
        code: "custom",
        message: "Tournament dates are out of order: Opens ≤ Latest Start ≤ Closes ≤ Results",
      });
    }

    if (latestStartAt + value.attemptDurationSeconds * 1000 > closesAt + 60000) {
      context.addIssue({
        code: "custom",
        message: "The closing time must allow sufficient duration for attempts starting at the latest start time.",
      });
    }
  });

export const invitationCreateSchema = z.object({
  intendedName: z.string().trim().min(1).max(80),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});

export const invitationRevokeSchema = z.object({
  invitationId: z.uuid(),
  reason: z.string().trim().min(3).max(300),
});

export const lobbyReadySchema = z.object({
  tournamentId: z.uuid(),
  ready: z.boolean(),
});

export const tournamentStartSchema = z.object({
  tournamentId: z.uuid(),
});

export const answerSubmissionSchema = z.object({
  slotNumber: z.number().int().min(1).max(100),
  choicePosition: z.number().int().min(1).max(4).nullable(),
});

export const scoreAdjustmentSchema = z.object({
  attemptId: z.uuid(),
  adjustment: z.number().int().min(-50000).max(50000),
  reason: z.string().trim().min(3).max(300),
});

export const tournamentReleaseSchema = z.object({
  tournamentId: z.uuid(),
});

export const tournamentWithholdSchema = z.object({
  tournamentId: z.uuid(),
  reason: z.string().trim().min(3).max(300),
});

export const standingsQuerySchema = z.object({
  tournamentId: z.uuid().optional(),
});

export const seasonStandingsQuerySchema = z.object({
  seasonId: z.uuid().optional(),
});

export const profileQuerySchema = z.object({
  userId: z.uuid().optional(),
});

export const fairplayEventTypeSchema = z.enum([
  "VISIBILITY_HIDDEN",
  "WINDOW_BLUR",
  "FULLSCREEN_EXIT",
  "COPY_PASTE_ATTEMPT",
  "DEVTOOLS_OPENED",
  "DEVICE_MISMATCH",
  "RATE_ANOMALY",
]);

export const telemetryEventSchema = z.object({
  eventType: fairplayEventTypeSchema,
  slotNumber: z.number().int().min(1).max(100).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const fairplayReportsQuerySchema = z.object({
  tournamentId: z.uuid().optional(),
});

export const blueprintSlotItemSchema = z.object({
  slotNumber: z.number().int().min(1).max(100),
  equivalenceGroupId: z.uuid(),
  timeLimitSeconds: z.number().int().min(3).max(300).default(15),
});

export const blueprintSlotConfigSchema = z.object({
  slots: z.array(blueprintSlotItemSchema).min(1).max(100),
});

export const publishTournamentSchema = z.object({
  tournamentId: z.uuid(),
});

export const forceCloseTournamentSchema = z.object({
  tournamentId: z.uuid(),
  reason: z.string().trim().min(3).max(300),
});

export const disqualifyAttemptSchema = z.object({
  attemptId: z.uuid(),
  reason: z.string().trim().min(3).max(300),
});

export const tournamentAttemptsQuerySchema = z.object({
  tournamentId: z.uuid(),
});




