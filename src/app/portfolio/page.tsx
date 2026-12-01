import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Award } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCompetenciesForLearner, getLearnerByAuthUserId, getSubmissionsByLearner } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Portfolio",
  robots: { index: false, follow: false },
};

export default async function PortfolioPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  const learner = await getLearnerByAuthUserId(user.id);
  const competencies = learner ? await getCompetenciesForLearner(learner.id) : [];
  const submissions = learner ? await getSubmissionsByLearner(learner.id) : [];

  return (
    <div className="container max-w-5xl py-10 sm:py-14">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Award className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Portfolio</h1>
          <p className="text-sm text-muted-foreground">
            Demonstrated professional growth and career readiness.
          </p>
        </div>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Card className="card-surface">
          <CardHeader><CardTitle className="text-sm">Linked assessments</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">{submissions.length}</p>
            <p className="text-xs text-muted-foreground">Linked submission{submissions.length === 1 ? "" : "s"}</p>
          </CardContent>
        </Card>
        <Card className="card-surface">
          <CardHeader><CardTitle className="text-sm">Competencies</CardTitle></CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold">{competencies.length}</p>
            <p className="text-xs text-muted-foreground">
              {competencies.filter((c) => c.assessment_status === "verified").length} verified
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="card-surface mt-8">
        <CardHeader><CardTitle className="text-sm">Competency records</CardTitle></CardHeader>
        <CardContent>
          {competencies.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No competency records yet. Complete activities, submit evidence, and undergo reviews to build your portfolio.
            </p>
          ) : (
            <ul className="space-y-2">
              {competencies.map((competency) => (
                <li key={competency.id} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.02] p-2 text-sm">
                  <span className="font-medium">{competency.competency_name}</span>
                  <Badge variant={competency.assessment_status === "verified" ? "default" : "outline"}>
                    {competency.assessment_status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
