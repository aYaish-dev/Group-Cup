import { NextRequest, NextResponse } from "next/server";

import { invitationCreateSchema } from "@/lib/admin/schemas";
import { hasAuthenticatedSession } from "@/lib/auth/require-session";
import { getServerEnvironment } from "@/lib/env";
import { databaseError, invalidRequest } from "@/lib/http/responses";
import { createInvitationToken, hashInvitationToken } from "@/lib/security/invitations";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabase.schema("api").rpc("admin_list_invitations");
  if (error) return databaseError(error);
  return NextResponse.json({ invitations: data });
}

export async function POST(request: NextRequest) {
  const parsed = invitationCreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidRequest(parsed.error);

  const token = createInvitationToken();
  const expiresAt = new Date(Date.now() + parsed.data.expiresInDays * 86_400_000).toISOString();
  const supabase = await createClient();
  if (!(await hasAuthenticatedSession(supabase))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { data, error } = await supabase.schema("api").rpc("admin_create_invitation", {
    p_token_hash: hashInvitationToken(token),
    p_intended_name: parsed.data.intendedName,
    p_expires_at: expiresAt,
  });

  if (error) return databaseError(error);
  const { APP_ORIGIN } = getServerEnvironment();
  return NextResponse.json({
    invitationId: data,
    intendedName: parsed.data.intendedName,
    tokenPreview: token.slice(0, 6).toUpperCase(),
    inviteUrl: new URL(`/join/${token}`, APP_ORIGIN).toString(),
    expiresAt,
  }, { status: 201 });
}
