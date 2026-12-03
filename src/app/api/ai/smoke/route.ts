import { NextResponse } from "next/server";
import { AiAssistant } from "@/lib/ai/service";
import { createAiProvider } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";

// Protected smoke test for AI provider wiring. No secrets are returned.
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}` || request.headers.get("x-cron-secret") === secret;
}

export async function GET(request: Request): Promise<NextResponse> {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const provider = createAiProvider();
  const assistant = new AiAssistant(provider);
  const result = await assistant.explainActivity({
    title: "Smoke test: explain a daily activity",
    description: "Verify AI provider wiring and schema validation.",
    acceptanceCriteria: ["Returns valid JSON assistance"],
  });

  return NextResponse.json({
    providerName: provider.name,
    // source: "ai" => provider returned schema-valid output; else deterministic fallback
    source: result.source,
    aiGeneratedAssistance: result.aiGeneratedAssistance,
    formallyVerified: result.formallyVerified,
    explanationPreview: result.explanation.slice(0, 120),
  });
}
