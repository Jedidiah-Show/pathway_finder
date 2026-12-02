import { NextResponse } from "next/server";
import { z } from "zod";
import { claimAssessmentSubmission } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const claimSchema = z.object({ token: z.string().min(32).max(128) });

export async function POST(request: Request) {
  const parsed = claimSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid result token." }, { status: 400 });

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to claim this result." }, { status: 401 });

  try {
    const result = await claimAssessmentSubmission({
      authUserId: user.id,
      email: user.email ?? null,
      token: parsed.data.token,
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not claim this result.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
