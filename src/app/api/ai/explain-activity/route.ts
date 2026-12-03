import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AiAssistant } from "@/lib/ai/service";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional().or(z.literal("")),
  activityType: z.string().trim().max(50).optional().or(z.literal("")),
  estimatedMinutes: z.number().int().min(0).max(1440).optional(),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(500)).max(50).optional(),
  projectTitle: z.string().trim().max(200).optional().or(z.literal("")),
});

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const json = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const assistant = new AiAssistant();
  const result = await assistant.explainActivity({
    title: parsed.data.title,
    description: parsed.data.description || null,
    activityType: parsed.data.activityType || null,
    estimatedMinutes: parsed.data.estimatedMinutes ?? null,
    acceptanceCriteria: parsed.data.acceptanceCriteria ?? [],
    projectTitle: parsed.data.projectTitle || null,
  });

  // Read-only assistance; never marks work verified, never mutates roadmap.
  return NextResponse.json(result);
}
