import { randomUUID } from "node:crypto";

import { redeemInvitationSchema } from "@/lib/auth/schemas";
import { hashInvitationToken } from "@/lib/security/invitations";
import { createAdminClient } from "@/lib/supabase/admin";

const genericInvitationError = {
  error: "INVITATION_INVALID_OR_UNAVAILABLE",
};

export async function POST(request: Request) {
  const parsedBody = redeemInvitationSchema.safeParse(
    await request.json().catch(() => null),
  );

  if (!parsedBody.success) {
    return Response.json(genericInvitationError, { status: 400 });
  }

  const admin = createAdminClient();
  const claimId = randomUUID();
  const tokenHash = hashInvitationToken(parsedBody.data.token);
  const { data: claim, error: claimError } = await admin
    .schema("api")
    .rpc("claim_invitation", {
      p_claim_id: claimId,
      p_token_hash: tokenHash,
    });

  if (claimError || !claim || (Array.isArray(claim) && claim.length === 0)) {
    return Response.json(genericInvitationError, { status: 409 });
  }

  const claimedInvitation = Array.isArray(claim) ? claim[0] : claim;
  const { data: createdUser, error: createUserError } =
    await admin.auth.admin.createUser({
      email: parsedBody.data.email,
      password: parsedBody.data.password,
      email_confirm: true,
      user_metadata: {
        display_name: claimedInvitation.intended_name,
        invitation_id: claimedInvitation.invitation_id,
      },
    });

  if (createUserError || !createdUser.user) {
    await admin.schema("api").rpc("release_invitation_claim", {
      p_claim_id: claimId,
    });
    return Response.json(genericInvitationError, { status: 409 });
  }

  const { error: completionError } = await admin
    .schema("api")
    .rpc("complete_invitation", {
      p_claim_id: claimId,
      p_email: parsedBody.data.email,
      p_user_id: createdUser.user.id,
    });

  if (completionError) {
    await admin.auth.admin.deleteUser(createdUser.user.id);
    await admin.schema("api").rpc("release_invitation_claim", {
      p_claim_id: claimId,
    });
    return Response.json({ error: "ACCOUNT_ACTIVATION_FAILED" }, { status: 500 });
  }

  return Response.json({ ok: true }, { status: 201 });
}
