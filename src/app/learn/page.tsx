import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getLearnerByAuthUserId, getLearnerRoadmaps, getSubmissionsByLearner } from "@/lib/supabase/admin";
import { buildExecutionPlan, generateDailyActivities } from "@/lib/roadmaps/execution";
import { getAdminUser, createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Learning workspace",
  robots: { index: false, follow: false },
};

export default async function LearnPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/admin/login");

  const adminUser = await getAdminUser();
  if (adminUser) redirect("/admin");

  const learner = await getLearnerByAuthUserId(user.id);
  const submissions = learner ? await getSubmissionsByLearner(learner.id) : [];
  const roadmaps = learner ? await getLearnerRoadmaps(learner.id) : [];
  const latestRoadmap = roadmaps[0];
  const executionPlan = latestRoadmap ? buildExecutionPlan(latestRoadmap.roadmap) : null;
  const dailyActivities = executionPlan ? generateDailyActivities(executionPlan) : [];

  return (
    <div className="container max-w-5xl py-10 sm:py-14">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <BookOpen className="h-5 w-5" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Your learning workspace</h1>
          <p className="text-sm text-muted-foreground">Welcome to your Pathfinder learning space.</p>
        </div>
      </div>

      {learner ? (
        <Card className="card-surface mt-8">
          <CardHeader>
            <CardTitle className="text-sm">Learner</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge variant="secondary">{learner.display_name}</Badge>
              <Badge variant="outline">{user.email}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              You have {submissions.length} linked assessment submission
              {submissions.length === 1 ? "" : "s"} in your workspace.
            </p>
            {submissions.length > 0 ? (
              <div className="space-y-2">
                {submissions.map((submission) => (
                  <div
                    key={submission.id}
                    className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm"
                  >
                    <p className="font-medium">Submission {submission.id.slice(0, 8)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Submitted {new Date(submission.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
            {latestRoadmap ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Personalized roadmap</p>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm">
                  <p className="font-medium">{latestRoadmap.pathway_id}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {latestRoadmap.career_objective}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Status: {latestRoadmap.status}
                  </p>
                </div>
                {executionPlan ? (
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm">
                    <p className="text-sm font-medium">Execution plan</p>
                    {dailyActivities.length > 0 ? (
                      <ul className="mt-2 space-y-1">
                        {dailyActivities.map((activity) => (
                          <li key={activity.id} className="text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">{activity.title}</span>
                            {" · "}
                            {activity.activityType}
                            {" · "}
                            ~{Math.round(activity.estimatedMinutes / 60)}h
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <Card className="card-surface mt-8">
          <CardContent className="py-10 text-center">
            <p className="font-medium">No learning workspace is linked yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Complete the assessment to generate a private result, then a learning workspace can
              be linked to your learner account.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
