import { signInSchema } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const parsedBody = signInSchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 400 });
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsedBody.data);

  if (error) {
    return Response.json({ error: "INVALID_CREDENTIALS" }, { status: 401 });
  }

  return Response.json({ ok: true });
}
