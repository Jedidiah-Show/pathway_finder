import { NextResponse } from "next/server";
import {
  DuplicateSubmissionError,
  createSubmission,
  getActiveAssessmentVersion,
} from "@/lib/supabase/admin";
import { submissionSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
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
