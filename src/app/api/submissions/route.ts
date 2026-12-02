import { NextResponse } from "next/server";
import {
  DuplicateSubmissionError,
  createSubmission,
  getActiveAssessmentVersion,
} from "@/lib/supabase/admin";
import { submissionSchema } from "@/lib/validation";

export const runtime = "nodejs";

const submissionWindows = new Map<string, { count: number; resetAt: number }>();

function submissionRateAllowed(ip: string): boolean {
  const now = Date.now();
  const window = submissionWindows.get(ip);
  if (!window || window.resetAt <= now) {
    submissionWindows.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (window.count >= 5) return false;
  window.count += 1;
  return true;
}

export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  if (!submissionRateAllowed(ip)) {
    return NextResponse.json(
      { error: "Too many submissions. Please wait a minute and try again." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = submissionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please check your details and answer every question." },
      { status: 400 },
    );
  }

  try {
    const version = await getActiveAssessmentVersion();
    const { token } = await createSubmission(parsed.data, version.id);
    return NextResponse.json({ token }, { status: 201 });
  } catch (error) {
    if (error instanceof DuplicateSubmissionError) {
      return NextResponse.json(
        { error: "This assessment has already been submitted with these details." },
        { status: 409 },
      );
    }
    console.error("Submission failed", error);
    return NextResponse.json(
      { error: "We could not save your assessment. Please try again." },
      { status: 500 },
    );
  }
}
