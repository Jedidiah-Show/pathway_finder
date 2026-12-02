import { NextResponse } from "next/server";
import { getAdminSnapshot } from "@/lib/supabase/admin";
import { getAdminUser } from "@/lib/supabase/server";
import { availabilityLabel, experienceLabel } from "@/lib/validation";
import { PATHWAY_BY_ID, type PathwayId } from "@/lib/assessment/pathways";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function escapeCsv(value: string | number): string {
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const snapshot = await getAdminSnapshot();
    const header = [
      "submission_id",
      "full_name",
      "experience_level",
      "availability",
      "submitted_at",
      "first_choice_pathway",
      "scores_json",
      "answers_json",
    ];

    const rows = snapshot.submissions.map((submission) => {
      const participant = submission.participants;
      const firstId = submission.top_pathway_ids?.[0] as PathwayId | undefined;
      return [
        submission.id,
        participant?.full_name ?? "",
        experienceLabel(participant?.experience_level ?? ""),
        availabilityLabel(participant?.availability ?? ""),
        submission.created_at,
        firstId ? PATHWAY_BY_ID[firstId]?.name ?? firstId : "",
        JSON.stringify(submission.scores),
        JSON.stringify(submission.answers),
      ]
        .map(escapeCsv)
        .join(",");
    });

    const csv = [header.join(","), ...rows].join("\r\n");
    const filename = `pathfinder-submissions-${new Date().toISOString().slice(0, 10)}.csv`;

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("CSV export failed", error);
    return NextResponse.json({ error: "Could not export submissions." }, { status: 500 });
  }
}
