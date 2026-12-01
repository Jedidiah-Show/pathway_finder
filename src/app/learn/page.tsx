import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  getLearnerByAuthUserId,
  getLearnerRoadmaps,
  getSubmissionsByLearner,
  updateLearnerRoadmapActivityStatus,
} from "@/lib/supabase/admin";
import type { PersistedCareerRoadmap } from "@/lib/roadmaps/generate";
import { calculateLearnerProgress } from "@/lib/progress/calculate";
import { getAdminUser, createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Learning workspace",
  robots: { index: false, follow: false },
};

async function toggleActivityStatus(formData: FormData) {
  "use server";
  const learnerId = formData.get("learnerId") as string;
  const roadmapId = formData.get("roadmapId") as string;
  const activityId = formData.get("activityId") as string;
  const status = formData.get("status") as "planned" | "in_progress" | "completed";
  await updateLearnerRoadmapActivityStatus({ learnerId, roadmapId, activityId, status });
  redirect("/learn");
}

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
  const persistedRoadmap = latestRoadmap
    ? (latestRoadmap.roadmap as PersistedCareerRoadmap)
    : null;
  const dailyActivities = persistedRoadmap?.dailyActivities ?? [];
  const progress =
    dailyActivities.length > 0 ? calculateLearnerProgress(dailyActivities) : null;

  return (
    <div className="container max-w-5xl py-10 sm:py-14">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <BookOpen className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Your learning workspace
          </h1>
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
            {progress ? (
              <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm">
                <p className="text-sm font-medium">Execution progress</p>
                <div className="mt-2 flex items-center gap-2">
                  <Progress value={progress.completionPercent} className="h-3 flex-1" />
                  <span className="text-xs font-medium">
                    {progress.completedActivities}/{progress.totalActivities} activities
                  </span>
                  <span className="text-xs text-muted-foreground ml-auto">
                    {progress.completionPercent}%
                  </span>
                </div>
                {progress.weeklyProgress.length > 1 ? (
                  <div className="mt-2 space-y-1">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Weekly
                    </p>
                    {progress.weeklyProgress.map((week) => (
                      <div
                        key={week.week}
                        className="flex items-center justify-between text-xs text-muted-foreground"
                      >
                        <span>Week {week.week}</span>
                        <span>
                          {week.completed}/{week.total}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {persistedRoadmap ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">Personalized roadmap</p>
                  <Badge variant="outline">{persistedRoadmap.status}</Badge>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm">
                  <p className="font-medium">{persistedRoadmap.pathwayId}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {persistedRoadmap.careerObjective}
                  </p>
                </div>
                {dailyActivities.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Daily execution
                    </p>
                    <ul className="mt-2 space-y-1">
                      {dailyActivities.map((activity) => (
                        <li key={activity.id} className="flex items-center gap-2 p-2 rounded-lg border border-white/10 bg-white/[0.02]">
                          <form action={toggleActivityStatus} className="flex items-center gap-2 w-full">
                            <input type="hidden" name="learnerId" value={learner?.id ?? ""} />
                            <input type="hidden" name="roadmapId" value={persistedRoadmap.id} />
                            <input type="hidden" name="activityId" value={activity.id} />
                            <input
                              type="hidden"
                              name="status"
                              value={
                                activity.status === "completed"
                                  ? "planned"
                                  : "completed"
                              }
                            />
                            <Button
                              type="submit"
                              variant={activity.status === "completed" ? "default" : "outline"}
                              size="sm"
                              className="flex-1 text-left text-xs font-normal"
                            >
                              {activity.status === "completed" ? "✔ Mark planned" : "✔ Mark complete"}
                            </Button>
                            <Badge variant="outline" className="text-xs">
                              {activity.status}
                            </Badge>
                          </form>
                          <span className="text-xs text-muted-foreground">
                            {activity.activityType} · ~{Math.round(activity.estimatedMinutes / 60)}h
                          </span>
                        </li>
                      ))}
                    </ul>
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
