import { NextResponse } from "next/server";
import {
  getCompetenciesForLearner,
  getLearnerByAuthUserId,
  getLearnerRoadmaps,
  getReviewsForLearner,
  getSubmissionsByLearner,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

function escapeCsv(value: string | number): string {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const learner = await getLearnerByAuthUserId(user.id);
    if (!learner) return NextResponse.json({ error: "Learner not found" }, { status: 404 });

    const [submissions, roadmaps, competencies, reviews] = await Promise.all([
      getSubmissionsByLearner(learner.id),
      getLearnerRoadmaps(learner.id),
      getCompetenciesForLearner(learner.id),
      getReviewsForLearner(learner.id),
    ]);
    const header = [
      "record_type",
      "id",
      "title",
      "status",
      "detail",
      "created_at",
    ];
    const rows = [
      ...submissions.map((item) => [
        "assessment",
        item.id,
        "Linked assessment",
        "linked",
        JSON.stringify(item.top_pathway_ids),
        item.created_at,
      ]),
      ...roadmaps.map((item) => [
        "roadmap",
        item.id,
        item.career_objective,
        item.status,
        item.template_id ? `template:${item.template_id};v${item.template_version ?? 1}` : "snapshot",
        item.created_at,
      ]),
      ...competencies.map((item) => [
        "competency",
        item.id,
        item.competency_name,
        item.assessment_status,
        item.description ?? "",
        item.created_at,
      ]),
      ...reviews.map((item) => [
        "review",
        item.id,
        item.review_type,
        item.status,
        item.overall_feedback ?? "",
        item.created_at,
      ]),
    ].map((row) => row.map(escapeCsv).join(","));

    const csv = [header.join(","), ...rows].join("\r\n");
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="pathfinder-portfolio-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Portfolio export failed", error);
    return NextResponse.json({ error: "Could not export portfolio." }, { status: 500 });
  }
}
