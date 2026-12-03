import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookOpen, Users, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { calculateLearnerProgress } from "@/lib/progress/calculate";
import { type DailyActivity } from "@/lib/roadmaps/execution";
import {
  createImprovementAction,
  getEvidenceForLearner,
  getLearnerByAuthUserId,
  getLearnerRoadmaps,
  getSubmissionsByLearner,
  reviewEvidence,
  getLearnerProjectRecords,
  reviewLearnerProject,
  getMentorReviewQueue,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient, getAdminUser } from "@/lib/supabase/server";
import { improvementActionSchema, projectReviewSchema } from "@/lib/validation";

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

async function createAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  const parsed = improvementActionSchema.safeParse({
    learnerId: formData.get("learnerId"),
    reviewId: formData.get("reviewId") ?? "",
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    dueDate: formData.get("dueDate") ?? "",
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid improvement action.");

  await createImprovementAction({
    learnerId: parsed.data.learnerId,
    reviewId: parsed.data.reviewId || null,
    assignedBy: user.id,
    title: parsed.data.title,
    description: parsed.data.description,
    dueDate: parsed.data.dueDate || null,
  });
  redirect("/mentor/dashboard");
}

async function reviewEvidenceAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");

  const evidenceId = String(formData.get("evidenceId") ?? "");
  const learnerId = String(formData.get("learnerId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!evidenceId || !learnerId || !["reviewed", "requires_improvement"].includes(status)) {
    throw new Error("Invalid evidence review.");
  }
  await reviewEvidence({
    reviewerId: user.id,
    evidenceId,
    learnerId,
    status: status as "reviewed" | "requires_improvement",
  });
  redirect("/mentor/dashboard");
}

async function reviewProjectAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const parsed = projectReviewSchema.safeParse({
    learnerId: formData.get("learnerId"),
    projectType: formData.get("projectType"),
    projectId: formData.get("projectId"),
    status: formData.get("status"),
    strengths: formData.get("strengths") ?? "",
    weaknesses: formData.get("weaknesses") ?? "",
    blockers: formData.get("blockers") ?? "",
    overallFeedback: formData.get("overallFeedback") ?? "",
    actionItems: formData.get("actionItems") ?? "",
    criterionResults: formData.getAll("criterionResults"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid project review.");
  await reviewLearnerProject({
    reviewerId: user.id,
    learnerId: parsed.data.learnerId,
    projectType: parsed.data.projectType,
    projectId: parsed.data.projectId,
    status: parsed.data.status,
    strengths: parsed.data.strengths,
    weaknesses: parsed.data.weaknesses,
    blockers: parsed.data.blockers,
    overallFeedback: parsed.data.overallFeedback,
    actionItems: parsed.data.actionItems.split("\n").map((item) => item.trim()).filter(Boolean),
    criterionResults: parsed.data.criterionResults,
  });
  redirect("/mentor/dashboard");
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
    evidence: Awaited<ReturnType<typeof getEvidenceForLearner>>;
    projects: Awaited<ReturnType<typeof getLearnerProjectRecords>> | null;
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
    const evidence = await getEvidenceForLearner(assignment.learner_id);
    let projects: Awaited<ReturnType<typeof getLearnerProjectRecords>> | null = null;
    if (latestRoadmap) {
      try {
        projects = await getLearnerProjectRecords(assignment.learner_id, latestRoadmap.id);
      } catch (error) {
        console.error("Learner project records unavailable", error);
      }
    }

    learners.push({
      id: learner?.id ?? assignment.learner_id,
      displayName: learner?.display_name ?? "Learner",
      email,
      submissionCount: submissions.length,
      completionPercent: progress?.completionPercent ?? 0,
      evidence,
      projects,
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

      <MentorReviewQueue mentorId={user.id} />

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
                {learner.evidence.length > 0 ? (
                  <div className="space-y-2 rounded-lg border border-white/10 p-3">
                    <p className="text-sm font-medium">Submitted evidence</p>
                    {learner.evidence.map((item) => (
                      <div key={item.id} className="flex flex-col gap-2 border-t border-white/10 pt-2 first:border-0 first:pt-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <a
                            href={item.external_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm text-primary underline"
                          >
                            {item.title}
                          </a>
                          <Badge variant="outline">{item.review_status}</Badge>
                        </div>
                        {item.review_status === "pending" ? (
                          <form action={reviewEvidenceAction} className="flex gap-2">
                            <input type="hidden" name="evidenceId" value={item.id} />
                            <input type="hidden" name="learnerId" value={learner.id} />
                            <Button type="submit" name="status" value="reviewed" size="sm" variant="outline">
                              Mark reviewed
                            </Button>
                            <Button type="submit" name="status" value="requires_improvement" size="sm" variant="outline">
                              Needs improvement
                            </Button>
                          </form>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                {learner.projects ? (
                  <div className="space-y-2 rounded-lg border border-white/10 p-3">
                    <p className="text-sm font-medium">Project reviews</p>
                    {[
                      ...learner.projects.weekly.map((project) => ({ project, type: "weekly" as const })),
                      ...learner.projects.monthly.map((project) => ({ project, type: "monthly" as const })),
                      ...learner.projects.capstones.map((project) => ({ project, type: "capstone" as const })),
                      ...learner.projects.capstoneMilestones.map((project) => ({ project, type: "capstone_milestone" as const })),
                    ].map(({ project, type }) => {
                      const typeLabel = type === "capstone_milestone" ? "capstone milestone" : type;
                      const latestReview = learner.projects?.reviews.find(
                        (review) => review.project_type === type && review.project_id === project.id,
                      );
                      const projectEvidence = (learner.projects?.evidence ?? []).filter(
                        (evidence) => evidence.project_type === type && evidence.project_id === project.id,
                      );
                      return (
                        <div key={`${type}-${String(project.id)}`} className="flex flex-col gap-2 border-t border-white/10 pt-2 first:border-0 first:pt-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm">{String(project.title)}</span>
                            <Badge variant="outline">
                              {typeLabel} · {String(latestReview?.review_status ?? project.status)}
                            </Badge>
                          </div>
                          {typeof latestReview?.overall_feedback === "string" ? (
                            <p className="text-xs text-muted-foreground">{latestReview.overall_feedback}</p>
                          ) : null}
                          <div className="space-y-1 text-xs text-muted-foreground">
                            {projectEvidence.map((evidence) => (
                              <a
                                key={String(evidence.id)}
                                href={typeof evidence.external_url === "string" ? evidence.external_url : undefined}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block text-primary underline"
                              >
                                {String(evidence.title)}
                              </a>
                            ))}
                            {projectEvidence.length === 0 ? <p>No evidence submitted.</p> : null}
                          </div>
                          {String(project.status) !== "verified" ? (
                            <form action={reviewProjectAction} className="grid gap-2 rounded-md border border-white/10 p-2">
                              <input type="hidden" name="learnerId" value={learner.id} />
                              <input type="hidden" name="projectType" value={type} />
                              <input type="hidden" name="projectId" value={String(project.id)} />
                              {Array.isArray(project.acceptance_criteria) ? (
                                <fieldset className="grid gap-1">
                                  <legend className="text-xs font-medium">Acceptance criteria</legend>
                                  {(project.acceptance_criteria as unknown[])
                                    .filter((criterion): criterion is string => typeof criterion === "string")
                                    .map((criterion, index) => (
                                      <label key={`${index}-${criterion}`} className="flex items-start gap-2 text-xs">
                                        <input type="checkbox" name="criterionResults" value={criterion} />
                                        <span>{criterion}</span>
                                      </label>
                                    ))}
                                </fieldset>
                              ) : null}
                              <textarea
                                name="strengths"
                                maxLength={2000}
                                placeholder="Strengths observed"
                                aria-label="Strengths observed"
                                className="min-h-16 rounded-md border border-white/10 bg-white/[0.02] p-2 text-xs"
                              />
                              <textarea
                                name="weaknesses"
                                maxLength={2000}
                                placeholder="Gaps or weaknesses"
                                aria-label="Gaps or weaknesses"
                                className="min-h-16 rounded-md border border-white/10 bg-white/[0.02] p-2 text-xs"
                              />
                              <textarea
                                name="blockers"
                                maxLength={2000}
                                placeholder="Blockers"
                                aria-label="Blockers"
                                className="min-h-16 rounded-md border border-white/10 bg-white/[0.02] p-2 text-xs"
                              />
                              <textarea
                                name="overallFeedback"
                                required
                                minLength={10}
                                maxLength={3000}
                                placeholder="Actionable feedback (at least 10 characters)"
                                aria-label="Actionable feedback"
                                className="min-h-20 rounded-md border border-white/10 bg-white/[0.02] p-2 text-xs"
                              />
                              <textarea
                                name="actionItems"
                                maxLength={2000}
                                placeholder="Next actions, one per line"
                                aria-label="Next actions, one per line"
                                className="min-h-16 rounded-md border border-white/10 bg-white/[0.02] p-2 text-xs"
                              />
                              <div className="flex flex-wrap gap-2">
                                <Button type="submit" name="status" value="reviewed" size="sm" variant="outline">Mark reviewed</Button>
                                <Button type="submit" name="status" value="verified" size="sm">Verify</Button>
                                <Button type="submit" name="status" value="requires_improvement" size="sm" variant="outline">Needs improvement</Button>
                              </div>
                            </form>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                <form action={createAction} className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-2">
                  <input type="hidden" name="learnerId" value={learner.id} />
                  <div className="space-y-1">
                    <Label htmlFor={`action-title-${learner.id}`}>Improvement action</Label>
                    <Input
                      id={`action-title-${learner.id}`}
                      name="title"
                      required
                      minLength={3}
                      maxLength={150}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`action-due-${learner.id}`}>Due date</Label>
                    <Input
                      id={`action-due-${learner.id}`}
                      name="dueDate"
                      type="date"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor={`action-description-${learner.id}`}>Description</Label>
                    <Input
                      id={`action-description-${learner.id}`}
                      name="description"
                      maxLength={2000}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Button type="submit" size="sm" variant="outline">Assign action</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

async function MentorReviewQueue({ mentorId }: { mentorId: string }) {
  let queue: Awaited<ReturnType<typeof getMentorReviewQueue>> = [];
  try {
    queue = await getMentorReviewQueue(mentorId);
  } catch {
    queue = [];
  }
  const totalPending = queue.reduce((n, q) => n + q.pendingEvidenceCount + q.submittedProjectsCount + q.submittedCapstoneMilestonesCount, 0);
  return (
    <Card className="card-surface mt-8">
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">Review queue</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p className="text-muted-foreground">{totalPending} item(s) awaiting review across {queue.length} assigned learner(s).</p>
        {queue.length === 0 ? <p className="text-muted-foreground">No assigned learners.</p> : queue.map((q) => (
          <div key={q.learnerId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 p-2">
            <span className="font-medium">{q.learnerName}</span>
            <span className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <Badge variant="outline">{q.pendingEvidenceCount} evidence</Badge>
              <Badge variant="outline">{q.submittedProjectsCount} projects</Badge>
              <Badge variant="outline">{q.submittedCapstoneMilestonesCount} milestones</Badge>
              <Badge variant="outline">{q.openImprovementActionsCount} actions</Badge>
              <Badge variant="outline">{q.overdueActivitiesCount} overdue</Badge>
              <Badge variant="outline">{q.blockedActivitiesCount} blocked</Badge>
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
