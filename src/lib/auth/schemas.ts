import { z } from "zod";

export const signInSchema = z.object({
  email: z.email().max(254).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(10).max(128),
});

export const redeemInvitationSchema = signInSchema.extend({
  token: z.string().min(24).max(160),
});

export type SignInInput = z.infer<typeof signInSchema>;
export type RedeemInvitationInput = z.infer<typeof redeemInvitationSchema>;
