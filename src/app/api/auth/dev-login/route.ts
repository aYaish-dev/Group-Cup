import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const devLoginSchema = z.object({
  role: z.enum(["OWNER", "ADMIN", "PLAYER"]),
});

const DEV_ACCOUNTS = {
  OWNER: {
    email: "owner@groupcup.internal",
    password: "Password123!",
    displayName: "Platform Owner",
    role: "OWNER" as const,
  },
  ADMIN: {
    email: "admin@groupcup.internal",
    password: "Password123!",
    displayName: "Tournament Admin",
    role: "ADMIN" as const,
  },
  PLAYER: {
    email: "player1@groupcup.internal",
    password: "Password123!",
    displayName: "ShadowSniper",
    role: "PLAYER" as const,
  },
};

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = devLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role specified" }, { status: 400 });
  }

  const account = DEV_ACCOUNTS[parsed.data.role];
  const supabase = await createClient();
  const admin = createAdminClient();

  // 1. Ensure user exists in Supabase Auth (via admin client to bypass public signup restrictions)
  let userId: string | null = null;
  const { data: listData } = await admin.auth.admin.listUsers();
  const existingUser = listData?.users.find((u) => u.email?.toLowerCase() === account.email.toLowerCase());

  if (existingUser) {
    userId = existingUser.id;
  } else {
    const { data: createdUser, error: createUserError } = await admin.auth.admin.createUser({
      email: account.email,
      password: account.password,
      email_confirm: true,
      user_metadata: {
        display_name: account.displayName,
        role: account.role,
      },
    });

    if (!createUserError && createdUser.user) {
      userId = createdUser.user.id;
    }
  }

  // 2. Ensure profile exists in private.profiles with correct role & no lock
  if (userId) {
    try {
      await admin
        .schema("private")
        .from("profiles")
        .upsert({
          user_id: userId,
          display_name: account.displayName,
          email: account.email.toLowerCase(),
          role: account.role,
          locked_at: null,
        });
    } catch {
      // Fallback
    }

    try {
      await admin
        .from("profiles")
        .upsert({
          user_id: userId,
          display_name: account.displayName,
          email: account.email.toLowerCase(),
          role: account.role,
        });
    } catch {
      // Fallback
    }
  }

  // 3. Establish browser session cookies via Admin Token Link
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: account.email,
  });

  let session: unknown = null;

  if (linkData?.properties?.hashed_token) {
    const { data: otpData, error: otpError } = await supabase.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: "email",
    });

    if (!otpError && otpData.session) {
      session = otpData.session;
    }
  }

  // Fallback: try password sign-in if token verification did not return session
  if (!session) {
    const signInRes = await supabase.auth.signInWithPassword({
      email: account.email,
      password: account.password,
    });
    if (signInRes.data?.session) {
      session = signInRes.data.session;
    } else if (!linkData?.properties?.hashed_token) {
      return NextResponse.json(
        { error: `Could not authenticate as ${account.role}: ${linkError?.message || signInRes.error?.message}` },
        { status: 400 },
      );
    }
  }

  return NextResponse.json({
    ok: true,
    session,
    role: account.role,
    email: account.email,
    redirect: account.role === "PLAYER" ? "/tournaments" : "/admin/dashboard",
  });
}
