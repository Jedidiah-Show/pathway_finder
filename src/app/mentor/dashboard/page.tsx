import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookOpen, Users, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { calculateLearnerProgress } from "@/lib/progress/calculate";
import { type DailyActivity } from "@/lib/roadmaps/execution";
import {
  getLearnerByAuthUserId,
  getLearnerRoadmaps,
  getSubmissionsByLearner,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient, getAdminUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mentor dashboard",
  robots: { index: false, follow: false },
};

async function isMentor(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, userId: string) {
  const { data } = await supabase
    .from("mentor_assignments")
    .select("id")
    .eq("mentor_id", userId)
    .eq("status", "active")
    .maybeSingle();
  return Boolean(data);
}

export default async function MentorDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/admin/login");

  const adminUser = await getAdminUser();
  const mentorFlag = adminUser ? true : await isMentor(supabase, user.id);
  if (!mentorFlag) redirect("/admin/login");

  const {
    data: assignments,
    error: assignmentsError,
  } = await supabase
    .from("mentor_assignments")
    .select("id, learner_id")
    .eq("mentor_id", user.id)
    .eq("status", "active");

  if (assignmentsError) {
    console.error("Mentor dashboard failed", assignmentsError);
    return (
      <div className="container py-12">
        <AlertCircle className="text-red-500" />
        <h1 className="text-xl font-semibold">Unable to load your assigned learners</h1>
        <p className="mt-2 text-muted-foreground">
          Check your Supabase configuration and try again later.
        </p>
      </div>
    );
  }

  const learners: Array<{
    id: string;
    displayName: string;
    email: string | null;
    submissionCount: number;
    completionPercent: number;
  }> = [];

  for (const assignment of assignments ?? []) {
    const { data: learner } = await supabase
      .from("learners")
      .select("id, display_name, auth_user_id")
      .eq("id", assignment.learner_id)
      .single();

    let email: string | null = null;
    if (learner?.auth_user_id) {
      const { data: authUser } = await supabase.auth.admin
        .getUserById(learner.auth_user_id)
        .catch(() => ({ data: null }));
      email = authUser?.user?.email ?? null;
    }

    const submissions = await getSubmissionsByLearner(assignment.learner_id);
    const roadmaps = await getLearnerRoadmaps(assignment.learner_id);
    const latestRoadmap = roadmaps[0];
    const persistedRoadmap = latestRoadmap
      ? (latestRoadmap.roadmap as { dailyActivities?: Array<{ status: string }> })
      : null;
    const dailyActivities = (persistedRoadmap?.dailyActivities ?? []) as DailyActivity[];
    const progress =
      dailyActivities.length > 0 ? calculateLearnerProgress(dailyActivities) : null;

    learners.push({
      id: learner?.id ?? assignment.learner_id,
      displayName: learner?.display_name ?? "Learner",
      email,
      submissionCount: submissions.length,
      completionPercent: progress?.completionPercent ?? 0,
    });
  }

  learners.sort((a, b) => b.completionPercent - a.completionPercent);

  return (
    <div className="container max-w-5xl py-10 sm:py-14">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Users className="h-6 w-6" />
        </span>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Mentor dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Monitor your assigned learners' execution progress.
          </p>
        </div>
      </div>

      {learners.length === 0 ? (
        <Card className="card-surface mt-8">
          <CardContent className="py-10 text-center">
            <p className="font-medium">No learners are assigned to you yet.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              An administrator can assign learners to your account from the admin area.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="mt-8 space-y-4">
          {learners.map((learner) => (
            <Card key={learner.id} className="card-surface">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{learner.displayName}</CardTitle>
                <Badge variant="outline">
                  {learner.completionPercent}% complete
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    {learner.email ?? "No email on file"}
                  </p>
                  <Badge variant="secondary">
                    {learner.submissionCount} linked submission
                    {learner.submissionCount === 1 ? "" : "s"}
                  </Badge>
                </div>
                <Progress value={learner.completionPercent} className="h-3" />
                <p className="text-xs text-muted-foreground">
                  Execution progress
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
