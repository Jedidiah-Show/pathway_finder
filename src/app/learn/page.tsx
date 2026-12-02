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
  ensureLearner,
  getEvidenceForLearner,
  getJournalEntriesForLearner,
  getLearnerRoadmaps,
  getReviewsForLearner,
  getSubmissionsByLearner,
  updateLearnerRoadmapActivityStatus,
} from "@/lib/supabase/admin";
import type { EvidenceRecord } from "@/lib/supabase/admin";
import type { JournalEntryRecord } from "@/lib/supabase/admin";
import type { PersistedCareerRoadmap } from "@/lib/roadmaps/generate";
import { calculateLearnerProgress } from "@/lib/progress/calculate";
import { getAdminUser, createSupabaseServerClient } from "@/lib/supabase/server";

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
  const learnerId = formData.get("learnerId") as string;
  const roadmapId = formData.get("roadmapId") as string;
  const activityId = formData.get("activityId") as string;
  const status = formData.get("status") as "planned" | "in_progress" | "completed";
  await updateLearnerRoadmapActivityStatus({ learnerId, roadmapId, activityId, status });
  redirect("/learn");
}

async function submitEvidence(formData: FormData) {
  "use server";
  const learnerId = formData.get("learnerId") as string;
  const activityId = formData.get("activityId") as string;
  const evidenceType = formData.get("evidenceType") as string;
  const title = formData.get("title") as string;
  const description = formData.get("description") as string | null;
  const externalUrl = formData.get("externalUrl") as string;
  await createEvidence({
    learnerId,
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
  const learnerId = formData.get("learnerId") as string;
  const activityId = (formData.get("activityId") as string) || null;
  const entryDate = formData.get("entryDate") as string;
  const whatILearned = formData.get("whatILearned") as string | null;
  const whatIPractised = formData.get("whatIPractised") as string | null;
  const whatIBuilt = formData.get("whatIBuilt") as string | null;
  const challenges = formData.get("challenges") as string | null;
  const resolution = formData.get("resolution") as string | null;
  const nextSteps = formData.get("nextSteps") as string | null;
  await createJournalEntry({
    learnerId,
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
  const learnerId = formData.get("learnerId") as string;
  const activityId = (formData.get("activityId") as string) || null;
  const reviewType = (formData.get("reviewType") as string) || "daily_self_review";
  const periodStart = formData.get("periodStart") as string | null;
  const periodEnd = formData.get("periodEnd") as string | null;
  const strengths = formData.get("strengths") as string | null;
  const weaknesses = formData.get("weaknesses") as string | null;
  const blockers = formData.get("blockers") as string | null;
  const actionItems = formData.get("actionItems") as string | null;
  const overallFeedback = formData.get("overallFeedback") as string | null;
  await createReview({
    learnerId,
    activityId,
    reviewType,
    periodStart,
    periodEnd,
    reviewData: {},
    strengths,
    weaknesses,
    blockers,
    actionItems,
    overallFeedback,
  });
  redirect("/learn");
}

export default async function LearnPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const adminUser = await getAdminUser();
  if (adminUser) redirect("/admin");

  const learner = await ensureLearner(user.id, user.email ?? null);
  const submissions = learner ? await getSubmissionsByLearner(learner.id) : [];
  const roadmaps = learner ? await safeFetch(() => getLearnerRoadmaps(learner.id)) : [];
  const latestRoadmap = roadmaps[0];
  const persistedRoadmap = latestRoadmap
    ? (latestRoadmap.roadmap as PersistedCareerRoadmap)
    : null;
  const dailyActivities = persistedRoadmap?.dailyActivities ?? [];
  const progress =
    dailyActivities.length > 0 ? calculateLearnerProgress(dailyActivities) : null;
  const learnerEvidence = learner ? await safeFetch(() => getEvidenceForLearner(learner.id)) : [];
  const journalEntries = learner ? await safeFetch(() => getJournalEntriesForLearner(learner.id)) : [];
  const learnerReviews = learner ? await safeFetch(() => getReviewsForLearner(learner.id)) : [];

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
                      {dailyActivities.map((activity) => {
                        const activityEvidence = learnerEvidence.filter(
                          (evidence) => evidence.activity_id === activity.id,
                        );
                        return (
                          <li key={activity.id} className="flex flex-col gap-2 p-3 rounded-lg border border-white/10 bg-white/[0.02] text-sm">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <form action={toggleActivityStatus} className="flex items-center gap-2">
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
                              <input type="hidden" name="learnerId" value={learner?.id ?? ""} />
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
                    <input type="hidden" name="learnerId" value={learner.id} />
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
                      <input type="hidden" name="learnerId" value={learner.id} />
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
