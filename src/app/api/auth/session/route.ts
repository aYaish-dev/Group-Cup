import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData?.user) {
    return Response.json({ authenticated: false }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .schema("api")
    .rpc("get_my_profile");

  if (profileError || !profile) {
    return Response.json({
      authenticated: true,
      profile: {
        user_id: userData.user.id,
        display_name:
          (userData.user.user_metadata?.display_name as string) ||
          userData.user.email?.split("@")[0] ||
          "Player",
        email: userData.user.email,
        role: (userData.user.user_metadata?.role as string) || "PLAYER",
      },
    });
  }

  const userProfile = Array.isArray(profile) ? profile[0] : profile;
  return Response.json({ authenticated: true, profile: userProfile });
}
