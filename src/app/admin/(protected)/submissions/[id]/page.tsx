import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertCircle, ArrowLeft, FileText } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PATHWAY_BY_ID, type PathwayId } from "@/lib/assessment/pathways";
import { QUESTIONS } from "@/lib/assessment/questions";
import { rankPathways } from "@/lib/assessment/scoring";
import { getSubmissionById } from "@/lib/supabase/admin";
import { availabilityLabel, experienceLabel } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Submission details",
  robots: { index: false, follow: false },
};

export default async function SubmissionDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let submission;
  try {
    submission = await getSubmissionById(id);
  } catch (error) {
    console.error("Could not load submission details", error);
    return (
      <div className="container py-12">
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Could not load submission</AlertTitle>
          <AlertDescription>Please try again.</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!submission) notFound();

  const participant = submission.participants;
  const ranking = rankPathways(submission.answers);

  return (
    <div className="container max-w-5xl py-10 sm:py-14">
      <Button asChild variant="ghost" size="sm" className="mb-6">
        <Link href="/admin">
          <ArrowLeft className="h-4 w-4" /> Back to dashboard
        </Link>
      </Button>

      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <FileText className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {participant?.full_name ?? "Unknown participant"}
          </h1>
          <p className="text-sm text-muted-foreground">
            Submitted {new Date(submission.created_at).toLocaleString()}
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Badge variant="outline">{experienceLabel(participant?.experience_level ?? "")}</Badge>
        <Badge variant="outline">{availabilityLabel(participant?.availability ?? "")}</Badge>
        <Badge variant="secondary">Submission ID: {submission.id.slice(0, 8)}</Badge>
      </div>

      <section className="mt-10" aria-labelledby="scores-heading">
        <h2 id="scores-heading" className="text-xl font-semibold tracking-tight">
          Pathway scores
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Recomputed from the stored answers using the active scoring engine.
        </p>
        <Card className="card-surface mt-4 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead className="border-b border-white/10 bg-white/[0.03] text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Rank</th>
                  <th scope="col" className="px-4 py-3 font-medium">Pathway</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Score</th>
                </tr>
              </thead>
              <tbody>
                {ranking.ranking.map((pathway) => (
                  <tr key={pathway.id} className="border-b border-white/5 last:border-0">
                    <td className="px-4 py-2.5 text-muted-foreground">#{pathway.rank}</td>
                    <td className="px-4 py-2.5">
                      {pathway.name}
                      {pathway.isTied ? (
                        <span className="ml-2 text-xs text-amber-300">tied</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{pathway.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section className="mt-10" aria-labelledby="answers-heading">
        <h2 id="answers-heading" className="text-xl font-semibold tracking-tight">
          Answer selections
        </h2>
        <div className="mt-4 space-y-3">
          {QUESTIONS.map((question) => {
            const selectedKey = submission.answers[question.id];
            const selected = question.options.find((option) => option.key === selectedKey);
            return (
              <Card key={question.id} className="card-surface">
                <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-6">
                  <div className="sm:w-12 sm:shrink-0">
                    <Badge variant="secondary">Q{question.number}</Badge>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{question.prompt}</p>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                      <span className="mr-1.5 font-semibold text-primary">{selectedKey}.</span>
                      {selected?.text ?? "No answer recorded"}
                    </p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <Card className="card-surface mt-10">
        <CardHeader>
          <CardTitle className="text-sm">Stored first-choice pathways</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {submission.top_pathway_ids.map((id) => (
            <Badge key={id} variant="outline">
              {PATHWAY_BY_ID[id as PathwayId]?.name ?? id}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
