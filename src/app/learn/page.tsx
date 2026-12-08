import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createEvidence,
  createJournalEntry,
  createReview,
  createDailyExecutionLog,
  ensureLearner,
  confirmLearnerPathway,
  ensureLearnerRoadmap,
  getConfirmedLearnerPathway,
  getEvidenceForLearner,
  getJournalEntriesForLearner,
  getLearnerRoadmaps,
  getReviewsForLearner,
  getSubmissionsByLearner,
  updateLearnerRoadmapActivityStatus,
  requireLearnerOwner,
  getLearnerProjectRecords,
  getLearnerTodayActivities,
  getLearnerFullSchedule,
  getReviewRecommendations,
  submitProjectEvidence,
  updateReviewRecommendation,
  rescheduleLearnerActivity,
} from "@/lib/supabase/admin";
import type { EvidenceRecord } from "@/lib/supabase/admin";
import type { JournalEntryRecord } from "@/lib/supabase/admin";
import type { PersistedCareerRoadmap } from "@/lib/roadmaps/generate";
import { calculateLearnerProgress } from "@/lib/progress/calculate";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PATHWAYS, type PathwayId } from "@/lib/assessment/pathways";
import { pathwaySelectionSchema } from "@/lib/validation";
import { dailyExecutionSchema } from "@/lib/validation";
import { rescheduleSchema } from "@/lib/validation";
import { reviewSchema } from "@/lib/validation";
import { projectEvidenceSchema } from "@/lib/validation";
import { assertOwnedLearner } from "@/lib/authz";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Learning workspace",
  robots: { index: false, follow: false },
};

async function safeFetch<T>(fn: () => Promise<T[]>, fallback: T[] = []): Promise<T[]> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

async function toggleActivityStatus(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  assertOwnedLearner(user.id, null, learner.id);
  const roadmapId = formData.get("roadmapId") as string;
  const activityId = formData.get("activityId") as string;
  const status = formData.get("status") as "planned" | "in_progress" | "completed";
  await updateLearnerRoadmapActivityStatus({ authUserId: user.id, learnerId: learner.id, roadmapId, activityId, status });
  redirect("/learn");
}

async function rescheduleActivity(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  const parsed = rescheduleSchema.safeParse({
    activityId: formData.get("activityId"),
    scheduledDate: formData.get("scheduledDate"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid reschedule.");
  await rescheduleLearnerActivity({
    authUserId: user.id,
    learnerId: learner.id,
    activityId: parsed.data.activityId,
    scheduledDate: parsed.data.scheduledDate,
    reason: parsed.data.reason,
  });
  redirect("/learn");
}

async function updateRecommendation(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  const recommendationId = String(formData.get("recommendationId") ?? "");
  const status = String(formData.get("status") ?? "");
  const scheduledDate = String(formData.get("scheduledDate") ?? "");
  if (!recommendationId || !["accepted", "dismissed", "converted"].includes(status)) {
    throw new Error("Invalid recommendation action.");
  }
  await updateReviewRecommendation({
    authUserId: user.id,
    recommendationId,
    learnerId: learner.id,
    status: status as "accepted" | "dismissed" | "converted",
    scheduledDate: scheduledDate || null,
  });
  redirect("/learn");
}

async function submitDailyExecution(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = dailyExecutionSchema.safeParse({
    roadmapId: formData.get("roadmapId"),
    activityId: formData.get("activityId"),
    executionDate: formData.get("executionDate"),
    timeSpentMinutes: Number(formData.get("timeSpentMinutes")),
    workSummary: formData.get("workSummary"),
    blockers: formData.get("blockers") ?? "",
    evidenceReference: formData.get("evidenceReference") ?? "",
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid daily execution.");

  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  assertOwnedLearner(user.id, null, learner.id);
  await createDailyExecutionLog({
    authUserId: user.id,
    learnerId: learner.id,
    roadmapId: parsed.data.roadmapId,
    activityId: parsed.data.activityId,
    executionDate: parsed.data.executionDate,
    timeSpentMinutes: parsed.data.timeSpentMinutes,
    workSummary: parsed.data.workSummary,
    blockers: parsed.data.blockers,
    evidenceReference: parsed.data.evidenceReference || null,
  });
  redirect("/learn");
}

async function submitEvidence(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  assertOwnedLearner(user.id, null, learner.id);
  const activityId = formData.get("activityId") as string;
  const evidenceType = formData.get("evidenceType") as string;
  const title = formData.get("title") as string;
  const description = formData.get("description") as string | null;
  const externalUrl = formData.get("externalUrl") as string;
  await createEvidence({
    authUserId: user.id,
    learnerId: learner.id,
    activityId,
    evidenceType,
    title,
    description,
    externalUrl,
  });
  redirect("/learn");
}

async function submitJournalEntry(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  assertOwnedLearner(user.id, null, learner.id);
  const activityId = (formData.get("activityId") as string) || null;
  const entryDate = formData.get("entryDate") as string;
  const whatILearned = formData.get("whatILearned") as string | null;
  const whatIPractised = formData.get("whatIPractised") as string | null;
  const whatIBuilt = formData.get("whatIBuilt") as string | null;
  const challenges = formData.get("challenges") as string | null;
  const resolution = formData.get("resolution") as string | null;
  const nextSteps = formData.get("nextSteps") as string | null;
  await createJournalEntry({
    authUserId: user.id,
    learnerId: learner.id,
    activityId,
    entryDate,
    whatILearned,
    whatIPractised,
    whatIBuilt,
    challenges,
    resolution,
    nextSteps,
  });
  redirect("/learn");
}

async function submitReview(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  assertOwnedLearner(user.id, null, learner.id);
  const reviewType = (formData.get("reviewType") as string) || "daily_self_review";
  const parsedReview = reviewSchema.safeParse({
    learnerId: learner.id,
    activityId: ((formData.get("activityId") as string) || "").trim(),
    reviewType,
    periodStart: ((formData.get("periodStart") as string) || "").trim(),
    periodEnd: ((formData.get("periodEnd") as string) || "").trim(),
    strengths: ((formData.get("strengths") as string) || "").trim(),
    weaknesses: ((formData.get("weaknesses") as string) || "").trim(),
    blockers: ((formData.get("blockers") as string) || "").trim(),
    actionItems: ((formData.get("actionItems") as string) || "").trim(),
    overallFeedback: ((formData.get("overallFeedback") as string) || "").trim(),
  });
  if (!parsedReview.success) {
    redirect("/learn?error=invalid-review");
  }
  await createReview({
    authUserId: user.id,
    learnerId: learner.id,
    activityId: parsedReview.data.activityId || null,
    reviewType: parsedReview.data.reviewType,
    periodStart: parsedReview.data.periodStart || null,
    periodEnd: parsedReview.data.periodEnd || null,
    reviewData: {},
    strengths: parsedReview.data.strengths || null,
    weaknesses: parsedReview.data.weaknesses || null,
    blockers: parsedReview.data.blockers || null,
    actionItems: parsedReview.data.actionItems || null,
    overallFeedback: parsedReview.data.overallFeedback || null,
  });
  redirect("/learn");
}

async function submitProjectEvidenceAction(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await requireLearnerOwner(user.id, user.email ?? null);
  const parsed = projectEvidenceSchema.safeParse({
    roadmapId: formData.get("roadmapId"),
    projectType: formData.get("projectType"),
    projectId: formData.get("projectId"),
    evidenceType: formData.get("evidenceType"),
    title: formData.get("title"),
    description: formData.get("description") ?? "",
    externalUrl: formData.get("externalUrl") ?? "",
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid project evidence.");
  await submitProjectEvidence({
    authUserId: user.id,
    learnerId: learner.id,
    roadmapId: parsed.data.roadmapId,
    projectType: parsed.data.projectType,
    projectId: parsed.data.projectId,
    evidenceType: parsed.data.evidenceType,
    title: parsed.data.title,
    description: parsed.data.description,
    externalUrl: parsed.data.externalUrl || null,
    storagePath: null,
  });
  redirect("/learn");
}

async function confirmPathway(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const parsed = pathwaySelectionSchema.safeParse({
    pathwayId: formData.get("pathwayId"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Invalid pathway selection.");
  }
  const learner = await requireLearnerOwner(user.id, user.email ?? null);

  await confirmLearnerPathway({
    authUserId: user.id,
    learnerId: learner.id,
    pathwayId: parsed.data.pathwayId,
    reason: parsed.data.reason,
  });
  // Provision a complete, template-driven (or deterministic complete generated
  // fallback) roadmap for the chosen pathway; never overwrites an existing one.
  await ensureLearnerRoadmap({
    learnerId: learner.id,
    authUserId: user.id,
    pathwayId: parsed.data.pathwayId,
    careerObjective: parsed.data.reason.trim() || `Pursue a career in ${parsed.data.pathwayId}`,
  });
  redirect("/today");
}

export default async function LearnPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");


  const learner = await ensureLearner(user.id, user.email ?? null);
  const submissions = learner ? await getSubmissionsByLearner(learner.id) : [];
  const confirmedPathway = learner ? await getConfirmedLearnerPathway(learner.id) : null;
  const roadmaps = learner ? await safeFetch(() => getLearnerRoadmaps(learner.id)) : [];
  const latestRoadmap = roadmaps[0];
  let projectRecords: Awaited<ReturnType<typeof getLearnerProjectRecords>> | null = null;
  if (learner && latestRoadmap) {
    try {
      projectRecords = await getLearnerProjectRecords(learner.id, latestRoadmap.id);
    } catch (error) {
      console.error("Learner project records unavailable", error);
    }
  }
  const persistedRoadmap = latestRoadmap
    ? (latestRoadmap.roadmap as PersistedCareerRoadmap)
    : null;
  const dailyActivities = persistedRoadmap?.dailyActivities ?? [];
  let fullSchedule: Awaited<ReturnType<typeof getLearnerFullSchedule>> = [];
  if (learner && latestRoadmap) {
    try { fullSchedule = await getLearnerFullSchedule(learner.id, latestRoadmap.id); } catch { fullSchedule = []; }
  }
  const progress =
    dailyActivities.length > 0 ? calculateLearnerProgress(dailyActivities) : null;
  const learnerEvidence = learner ? await safeFetch(() => getEvidenceForLearner(learner.id)) : [];
  const journalEntries = learner ? await safeFetch(() => getJournalEntriesForLearner(learner.id)) : [];
  const learnerReviews = learner ? await safeFetch(() => getReviewsForLearner(learner.id)) : [];
  let reviewRecommendations: Array<Record<string, unknown>> = [];
  if (learner) {
    try {
      reviewRecommendations = await getReviewRecommendations(learner.id);
    } catch (error) {
      console.error("Review recommendations unavailable", error);
    }
  }
  const todayKey = new Date().toISOString().slice(0, 10);
  let todayPlan = { today: [] as Awaited<ReturnType<typeof getLearnerTodayActivities>>["today"], overdue: [] as Awaited<ReturnType<typeof getLearnerTodayActivities>>["overdue"], upcoming: [] as Awaited<ReturnType<typeof getLearnerTodayActivities>>["upcoming"] };
  if (learner) {
    try {
      todayPlan = await getLearnerTodayActivities(learner.id, todayKey);
    } catch (error) {
      console.error("Scheduled activities unavailable", error);
    }
  }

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
        <Card className="card-surface mt-8 border-primary/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Today</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="default">{todayPlan.today.length} today</Badge>
              <Badge variant="outline">{todayPlan.overdue.length} overdue</Badge>
              <Badge variant="secondary">{todayPlan.upcoming.length} upcoming</Badge>
            </div>
            {reviewRecommendations.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Review recommendations
                </p>
                {reviewRecommendations.slice(0, 3).map((recommendation) => (
                  <div key={String(recommendation.id)} className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-2">
                    <p className="text-sm font-medium">{String(recommendation.title)}</p>
                    {recommendation.description ? (
                      <p className="mt-1 text-xs text-muted-foreground">{String(recommendation.description)}</p>
                    ) : null}
                    <form action={updateRecommendation} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="recommendationId" value={String(recommendation.id)} />
                      <Input
                        name="scheduledDate"
                        type="date"
                        className="h-8 w-40 text-xs"
                        defaultValue={todayKey}
                      />
                      <Button type="submit" name="status" value="accepted" size="sm" variant="outline">
                        Accept
                      </Button>
                      <Button type="submit" name="status" value="converted" size="sm">
                        Convert to activity
                      </Button>
                      <Button type="submit" name="status" value="dismissed" size="sm" variant="ghost">
                        Dismiss
                      </Button>
                    </form>
                  </div>
                ))}
              </div>
            ) : null}
            {todayPlan.today.length === 0 && todayPlan.overdue.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No scheduled work is due today or overdue. Review your upcoming priorities.
              </p>
            ) : (
              <ul className="space-y-2">
                {[...todayPlan.overdue, ...todayPlan.today]
                  .sort((a, b) => a.priority - b.priority)
                  .slice(0, 5)
                  .map((activity) => (
                    <li key={activity.id} className="rounded-lg border border-white/10 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{activity.title}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {activity.activity_type} · ~{activity.estimated_minutes} min · priority {activity.priority}
                          </p>
                        </div>
                        <Badge variant="outline">
                          {activity.blocked ? "blocked" : activity.status}
                        </Badge>
                      </div>
                      {activity.description ? (
                        <p className="mt-2 text-xs text-muted-foreground">{activity.description}</p>
                      ) : null}
                      <form action={rescheduleActivity} className="mt-3 flex flex-wrap gap-2">
                        <input type="hidden" name="activityId" value={activity.id} />
                        <Input
                          name="scheduledDate"
                          type="date"
                          className="h-8 w-40 text-xs"
                          defaultValue={todayKey}
                        />
                        <Input
                          name="reason"
                          placeholder="Reason"
                          className="h-8 min-w-40 flex-1 text-xs"
                          required
                          minLength={3}
                        />
                        <Button type="submit" size="sm" variant="outline">Reschedule</Button>
                      </form>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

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
            <Card className="border-white/10 bg-white/[0.02]">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Confirmed career pathway</CardTitle>
              </CardHeader>
              <CardContent>
                {confirmedPathway ? (
                  <div className="mb-4">
                    <Badge variant="secondary">
                      {PATHWAYS.find((pathway) => pathway.id === confirmedPathway.pathway_id)?.name ??
                        confirmedPathway.pathway_id}
                    </Badge>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {confirmedPathway.selection_source === "assessment_recommendation"
                        ? "Initial assessment recommendation"
                        : "Learner-confirmed selection"}
                    </p>
                  </div>
                ) : (
                  <p className="mb-4 text-sm text-muted-foreground">
                    No pathway has been confirmed yet. Claim an assessment result to start.
                  </p>
                )}
                {learner ? (
                  <form action={confirmPathway} className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="pathwayId">Choose pathway</Label>
                      <Select name="pathwayId" defaultValue={confirmedPathway?.pathway_id ?? undefined}>
                        <SelectTrigger id="pathwayId">
                          <SelectValue placeholder="Select a pathway" />
                        </SelectTrigger>
                        <SelectContent>
                          {PATHWAYS.map((pathway) => (
                            <SelectItem key={pathway.id} value={pathway.id as PathwayId}>
                              {pathway.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="reason">Reason for selection</Label>
                      <Input
                        id="reason"
                        name="reason"
                        required
                        minLength={3}
                        maxLength={500}
                        placeholder="What influenced this choice?"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button type="submit" size="sm">Confirm pathway</Button>
                    </div>
                  </form>
                ) : null}
                {projectRecords ? (
                  <div className="mt-3 space-y-3">
                    <div className="grid gap-2 text-xs sm:grid-cols-3">
                      <span className="rounded-md border border-white/10 px-2 py-1">
                        {projectRecords.monthly.length} monthly project
                        {projectRecords.monthly.length === 1 ? "" : "s"}
                      </span>
                      <span className="rounded-md border border-white/10 px-2 py-1">
                        {projectRecords.weekly.length} weekly project
                        {projectRecords.weekly.length === 1 ? "" : "s"}
                      </span>
                      <span className="rounded-md border border-white/10 px-2 py-1">
                        {projectRecords.capstones.length} capstone
                        {projectRecords.capstones.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    {[
                      ...projectRecords.weekly.map((project) => ({ project, type: "weekly" as const })),
                      ...projectRecords.monthly.map((project) => ({ project, type: "monthly" as const })),
                      ...projectRecords.capstones.map((project) => ({ project, type: "capstone" as const })),
                      ...projectRecords.capstoneMilestones.map((project) => ({ project, type: "capstone_milestone" as const })),
                    ].map(({ project, type }) => (
                      <form
                        key={`${type}-${String(project.id)}`}
                        action={submitProjectEvidenceAction}
                        className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-2"
                      >
                        <input type="hidden" name="roadmapId" value={latestRoadmap?.id ?? ""} />
                        <input type="hidden" name="projectType" value={type} />
                        <input type="hidden" name="projectId" value={String(project.id)} />
                        <div className="sm:col-span-2">
                          <p className="text-sm font-medium">{String(project.title)}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {type === "capstone_milestone" ? "Capstone milestone" : `${type} project`} · {String(project.status)}
                          </p>
                          {Array.isArray(project.deliverables) && project.deliverables.length > 0 ? (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Deliverables: {project.deliverables.filter((item): item is string => typeof item === "string").join(", ")}
                            </p>
                          ) : null}
                          {Array.isArray(project.acceptance_criteria) && project.acceptance_criteria.length > 0 ? (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Acceptance criteria: {project.acceptance_criteria.filter((item): item is string => typeof item === "string").join("; ")}
                            </p>
                          ) : null}
                        </div>
                        <Select name="evidenceType" defaultValue="github_repository">
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="github_repository">GitHub repository</SelectItem>
                            <SelectItem value="deployed_application">Deployed application</SelectItem>
                            <SelectItem value="document">Document</SelectItem>
                            <SelectItem value="screenshot">Screenshot</SelectItem>
                            <SelectItem value="other">Other</SelectItem>
                          </SelectContent>
                        </Select>
                        <Input name="title" required minLength={3} maxLength={150} placeholder="Evidence title" className="h-8 text-xs" />
                        <Input name="externalUrl" type="url" required placeholder="Evidence URL (HTTP or HTTPS)" className="h-8 text-xs sm:col-span-2" />
                        <Input name="description" maxLength={2000} placeholder="Short description" className="h-8 text-xs sm:col-span-2" />
                        <div className="sm:col-span-2">
                          <Button type="submit" size="sm" variant="outline">Submit project evidence</Button>
                        </div>
                      </form>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
            {fullSchedule.length > 0 ? (
              <details className="rounded-lg border border-white/10 p-3">
                <summary className="cursor-pointer text-sm font-medium">Complete roadmap — every day for the full duration</summary>
                <ol className="mt-3 max-h-96 space-y-1 overflow-y-auto text-xs">
                  {fullSchedule.map((activity) => (
                    <li key={activity.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-1">
                      <span className="font-medium">{activity.scheduledDate ?? "unscheduled"} · {activity.title}</span>
                      <span className="text-muted-foreground">{activity.activityType} · {activity.estimatedMinutes}m · {activity.status}{activity.projectTitle ? ` · ${activity.projectTitle}` : ""}</span>
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
            {latestRoadmap ? (
              <Card className="border-white/10 bg-white/[0.02]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Roadmap assignment</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p className="font-medium">{latestRoadmap.career_objective}</p>
                  {latestRoadmap.template_id ? (
                    <p className="text-xs text-muted-foreground">
                      Template v{latestRoadmap.template_version ?? 1}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Personal snapshot · template metadata not yet assigned
                    </p>
                  )}
                  {(latestRoadmap.start_date || latestRoadmap.target_end_date) ? (
                    <p className="text-xs text-muted-foreground">
                      {latestRoadmap.start_date
                        ? new Date(latestRoadmap.start_date).toLocaleDateString()
                        : "Start not set"}
                      {" – "}
                      {latestRoadmap.target_end_date
                        ? new Date(latestRoadmap.target_end_date).toLocaleDateString()
                        : "End not set"}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            ) : null}
            {fullSchedule.length === 0 && progress ? (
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
                {fullSchedule.length === 0 && dailyActivities.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Daily execution
                    </p>
                    <ul className="mt-2 space-y-1">
                      {dailyActivities.map((activity) => {
                        const activityEvidence = learnerEvidence.filter(
                          (evidence) => evidence.activity_id === activity.id,
                        );
                        return (
                          <li key={activity.id} className="flex flex-col gap-2 p-3 rounded-lg border border-white/10 bg-white/[0.02] text-sm">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <form action={toggleActivityStatus} className="flex items-center gap-2">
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
                                    variant={
                                      activity.status === "completed" ? "default" : "outline"
                                    }
                                    size="sm"
                                    className="text-left text-xs font-normal"
                                  >
                                    {activity.status === "completed"
                                      ? "✔ Mark planned"
                                      : "✔ Mark complete"}
                                  </Button>
                                  <Badge variant="outline" className="text-xs">
                                    {activity.status}
                                  </Badge>
                                </form>
                                <span className="text-xs text-muted-foreground ml-auto">
                                  {activity.activityType} ·
                                  ~{Math.round(activity.estimatedMinutes / 60)}h
                                </span>
                              </div>
                            </div>
                            <form action={submitDailyExecution} className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-2">
                              <input type="hidden" name="roadmapId" value={latestRoadmap?.id ?? ""} />
                              <input type="hidden" name="activityId" value={activity.id} />
                              <div className="space-y-1">
                                <Label htmlFor={`execution-date-${activity.id}`}>Date</Label>
                                <Input
                                  id={`execution-date-${activity.id}`}
                                  name="executionDate"
                                  type="date"
                                  required
                                  defaultValue={new Date().toISOString().slice(0, 10)}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor={`time-${activity.id}`}>Minutes worked</Label>
                                <Input
                                  id={`time-${activity.id}`}
                                  name="timeSpentMinutes"
                                  type="number"
                                  min={0}
                                  max={1440}
                                  required
                                />
                              </div>
                              <div className="space-y-1 sm:col-span-2">
                                <Label htmlFor={`summary-${activity.id}`}>What did you work on?</Label>
                                <Input
                                  id={`summary-${activity.id}`}
                                  name="workSummary"
                                  required
                                  minLength={3}
                                  maxLength={2000}
                                />
                              </div>
                              <div className="space-y-1 sm:col-span-2">
                                <Label htmlFor={`blockers-${activity.id}`}>Blockers</Label>
                                <Input
                                  id={`blockers-${activity.id}`}
                                  name="blockers"
                                  maxLength={1000}
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <Button type="submit" size="sm" variant="outline">Save execution log</Button>
                              </div>
                            </form>
                            {activityEvidence.length > 0 ? (
                              <div className="mt-2 space-y-1">
                                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                                  Evidence
                                </p>
                                {activityEvidence.map((evidence) => (
                                  <div
                                    key={evidence.id}
                                    className="flex items-center gap-2"
                                  >
                                    <a
                                      href={evidence.external_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-xs text-primary underline hover:no-underline"
                                    >
                                      {evidence.title}
                                    </a>
                                    <Badge variant="outline" className="text-xs">
                                      {evidence.evidence_type}
                                    </Badge>
                                    <span className="text-xs text-muted-foreground">
                                      {evidence.review_status}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : null}
                            <form action={submitEvidence} className="mt-2 flex gap-2">
                              <input type="hidden" name="activityId" value={activity.id} />
                              <Select defaultValue="other" name="evidenceType">
                                <SelectTrigger className="h-8 w-[120px]">
                                  <SelectValue placeholder="Type" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="github_repository">GitHub repository</SelectItem>
                                  <SelectItem value="deployed_application">
                                    Deployed application
                                  </SelectItem>
                                  <SelectItem value="document">Document</SelectItem>
                                  <SelectItem value="screenshot">Screenshot</SelectItem>
                                  <SelectItem value="other">Other</SelectItem>
                                </SelectContent>
                              </Select>
                              <Input
                                name="title"
                                placeholder="Evidence title"
                                className="h-8 flex-1 text-xs"
                              />
                              <Input
                                name="externalUrl"
                                placeholder="URL (GitHub, deployed app…)"
                                className="h-8 flex-1 text-xs"
                              />
                              <Button type="submit" size="sm">
                                Add evidence
                              </Button>
                            </form>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
            {learner ? (
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">Daily journal</p>
                  <Badge variant="outline">{journalEntries.length} entry
                    {journalEntries.length === 1 ? "" : "s"}</Badge>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm">
                  <form action={submitJournalEntry} className="space-y-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="entryDate">Date</Label>
                        <Input
                          id="entryDate"
                          name="entryDate"
                          type="date"
                          defaultValue={new Date().toISOString().slice(0, 10)}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="activityId">Activity (optional)</Label>
                        <Select defaultValue="" name="activityId">
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="None" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="">None</SelectItem>
                            {dailyActivities.map((activity) => (
                              <SelectItem key={activity.id} value={activity.id}>
                                Week {activity.week}: {activity.title}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="whatILearned">What I learned</Label>
                        <textarea
                          id="whatILearned"
                          name="whatILearned"
                          rows={2}
                          className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="whatIPractised">What I practised</Label>
                        <textarea
                          id="whatIPractised"
                          name="whatIPractised"
                          rows={2}
                          className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="whatIBuilt">What I built</Label>
                        <textarea
                          id="whatIBuilt"
                          name="whatIBuilt"
                          rows={2}
                          className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                        />
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="challenges">Challenges / blockers</Label>
                      <textarea
                        id="challenges"
                        name="challenges"
                        rows={2}
                        className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="resolution">Resolution</Label>
                      <textarea
                        id="resolution"
                        name="resolution"
                        rows={2}
                        className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="nextSteps">Next steps</Label>
                      <textarea
                        id="nextSteps"
                        name="nextSteps"
                        rows={2}
                        className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                      />
                    </div>
                    <Button type="submit" className="w-full text-sm">
                      Save journal entry
                    </Button>
                  </form>
                </div>
                {journalEntries.length > 0 ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                      Entries
                    </p>
                    {journalEntries.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-white/10 bg-white/[0.02] p-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{entry.entry_date}</span>
                          <span className="text-xs text-muted-foreground ml-auto">
                            Activity {entry.activity_id ?? "—"}
                          </span>
                        </div>
                        <div className="space-y-1 mt-1 text-sm text-muted-foreground">
                          {entry.what_i_learned && (
                            <div className="flex flex-col gap-1">
                              <span className="font-semibold text-[10px] uppercase">Learned</span>
                              <p>{entry.what_i_learned}</p>
                            </div>
                          )}
                          {entry.what_i_practised && (
                            <div className="flex flex-col gap-1">
                              <span className="font-semibold text-[10px] uppercase">Practised</span>
                              <p>{entry.what_i_practised}</p>
                            </div>
                          )}
                          {entry.what_i_built && (
                            <div className="flex flex-col gap-1">
                              <span className="font-semibold text-[10px] uppercase">Built</span>
                              <p>{entry.what_i_built}</p>
                            </div>
                          )}
                          {entry.challenges && (
                            <div className="flex flex-col gap-1">
                              <span className="font-semibold text-[10px] uppercase">Challenges</span>
                              <p>{entry.challenges}</p>
                            </div>
                          )}
                          {entry.resolution && (
                            <div className="flex flex-col gap-1">
                              <span className="font-semibold text-[10px] uppercase">Resolution</span>
                              <p>{entry.resolution}</p>
                            </div>
                          )}
                          {entry.next_steps && (
                            <div className="flex flex-col gap-1">
                              <span className="font-semibold text-[10px] uppercase">Next steps</span>
                              <p>{entry.next_steps}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
              {learner ? (
                <div className="mt-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">Reviews</p>
                    <Badge variant="outline">{learnerReviews.length} review
                      {learnerReviews.length === 1 ? "" : "s"}</Badge>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-sm">
                    <form action={submitReview} className="space-y-2">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <Label htmlFor="reviewType">Type</Label>
                          <Select defaultValue="daily_self_review" name="reviewType">
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="Daily self-review" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="daily_self_review">Daily self-review</SelectItem>
                              <SelectItem value="weekly_self_review">Weekly self-review</SelectItem>
                              <SelectItem value="monthly_review">Monthly review</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label htmlFor="activityId">Activity (optional)</Label>
                          <Select defaultValue="" name="activityId">
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="">None</SelectItem>
                              {dailyActivities.map((activity) => (
                                <SelectItem key={activity.id} value={activity.id}>
                                  Week {activity.week}: {activity.title}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <Label htmlFor="periodStart">Period start</Label>
                          <Input
                            id="periodStart"
                            name="periodStart"
                            type="date"
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label htmlFor="periodEnd">Period end</Label>
                          <Input
                            id="periodEnd"
                            name="periodEnd"
                            type="date"
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <div className="flex flex-col gap-1">
                          <Label htmlFor="strengths">Strengths</Label>
                          <textarea
                            id="strengths"
                            name="strengths"
                            rows={2}
                            className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label htmlFor="weaknesses">Weaknesses</Label>
                          <textarea
                            id="weaknesses"
                            name="weaknesses"
                            rows={2}
                            className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label htmlFor="blockers">Blockers</Label>
                          <textarea
                            id="blockers"
                            name="blockers"
                            rows={2}
                            className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                          />
                        </div>
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="actionItems">Action items</Label>
                        <textarea
                          id="actionItems"
                          name="actionItems"
                          rows={2}
                          className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label htmlFor="overallFeedback">Overall feedback</Label>
                        <textarea
                          id="overallFeedback"
                          name="overallFeedback"
                          rows={2}
                          className="h-16 text-xs rounded-md border border-white/10 bg-white/[0.02] focus:ring-2 focus:ring-primary p-2"
                        />
                      </div>
                      <Button type="submit" className="w-full text-sm">
                        Save review
                      </Button>
                    </form>
                  </div>
                  {learnerReviews.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Review history
                      </p>
                      {learnerReviews.map((review) => (
                        <div
                          key={review.id}
                          className="rounded-lg border border-white/10 bg-white/[0.02] p-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{review.review_type}</span>
                            <Badge variant="outline" className="text-xs">
                              {review.status}
                            </Badge>
                          </div>
                          <div className="space-y-1 mt-1 text-sm text-muted-foreground">
                            {review.period_start && (
                              <div className="flex items-center gap-1">
                                <span className="font-semibold text-[10px] uppercase">Period</span>
                                <p>
                                  {review.period_start}
                                  {review.period_end ? ` – ${review.period_end}` : ""}
                                </p>
                              </div>
                            )}
                            {review.strengths && (
                              <div className="flex flex-col gap-1">
                                <span className="font-semibold text-[10px] uppercase">Strengths</span>
                                <p>{review.strengths}</p>
                              </div>
                            )}
                            {review.weaknesses && (
                              <div className="flex flex-col gap-1">
                                <span className="font-semibold text-[10px] uppercase">Weaknesses</span>
                                <p>{review.weaknesses}</p>
                              </div>
                            )}
                            {review.blockers && (
                              <div className="flex flex-col gap-1">
                                <span className="font-semibold text-[10px] uppercase">Blockers</span>
                                <p>{review.blockers}</p>
                              </div>
                            )}
                            {review.action_items && (
                              <div className="flex flex-col gap-1">
                                <span className="font-semibold text-[10px] uppercase">Action items</span>
                                <p>{review.action_items}</p>
                              </div>
                            )}
                            {review.overall_feedback && (
                              <div className="flex flex-col gap-1">
                                <span className="font-semibold text-[10px] uppercase">Feedback</span>
                                <p>{review.overall_feedback}</p>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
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
