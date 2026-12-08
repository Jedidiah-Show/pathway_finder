import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AlertCircle, CalendarDays, Clock3, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ensureLearner,
  getLearnerRoadmaps,
  getLearnerProjectRecords,
  getLearnerTodayActivities,
  getReviewRecommendations,
  rescheduleLearnerActivity,
  setLearnerActivityBlocker,
  setLearnerActivityPriority,
  updateLearnerRoadmapActivityStatus,
  getEvidenceForLearner,
  createJournalEntry,
  createScheduledReview,
  getReviewsForLearner,
} from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { countUnreadNotifications } from "@/lib/notifications/service";
import { rescheduleSchema } from "@/lib/validation";
import { rankNextActivities } from "@/lib/roadmaps/today";
import { getNotificationPreferences } from "@/lib/notifications/service";
import { zonedParts } from "@/lib/notifications/time";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Today",
  robots: { index: false, follow: false },
};

async function updateStatus(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await ensureLearner(user.id, user.email ?? null);
  if (!learner) throw new Error("Learner profile not found.");
  const roadmapId = String(formData.get("roadmapId") ?? "");
  const activityId = String(formData.get("activityId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!roadmapId || !activityId || !["planned", "in_progress", "completed"].includes(status)) {
    throw new Error("Invalid activity status.");
  }
  await updateLearnerRoadmapActivityStatus({
    authUserId: user.id,
    learnerId: learner.id,
    roadmapId,
    activityId,
    status: status as "planned" | "in_progress" | "completed",
  });
  redirect("/today");
}

async function reschedule(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await ensureLearner(user.id, user.email ?? null);
  if (!learner) throw new Error("Learner profile not found.");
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
  redirect("/today");
}

async function setBlocker(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await ensureLearner(user.id, user.email ?? null);
  if (!learner) throw new Error("Learner profile not found.");
  await setLearnerActivityBlocker({
    authUserId: user.id,
    learnerId: learner.id,
    activityId: String(formData.get("activityId") ?? ""),
    blocked: formData.get("blocked") === "true",
    reason: String(formData.get("reason") ?? "").trim() || null,
  });
  redirect("/today");
}



async function addJournal(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await ensureLearner(user.id, user.email ?? null);
  if (!learner) throw new Error("Learner profile not found.");
  // Learner local date in their timezone, not server UTC.
  let todayKey = new Date().toISOString().slice(0, 10);
  try {
    const notifPrefs = await getNotificationPreferences(user.id);
    todayKey = zonedParts(new Date(), notifPrefs.timezone).isoDate;
  } catch { /* fall back to UTC date */ }
  const read = (name: string) => { const v = formData.get(name); return v ? String(v).trim() || null : null; };
  await createJournalEntry({
    authUserId: user.id,
    learnerId: learner.id,
    activityId: null,
    entryDate: todayKey,
    whatILearned: read("whatILearned"),
    whatIPractised: read("whatIPractised"),
    whatIBuilt: read("whatIBuilt"),
    challenges: read("challenges"),
    resolution: read("resolution"),
    nextSteps: read("nextSteps"),
  });
  redirect("/today");
}

async function generateScheduledReview(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await ensureLearner(user.id, user.email ?? null);
  if (!learner) throw new Error("Learner profile not found.");
  const periodType = formData.get("periodType") === "monthly" ? "monthly" : "weekly";
  const aiAssistedReview = formData.get("aiAssistedReview") === "on";
  await createScheduledReview({
    authUserId: user.id,
    learnerId: learner.id,
    periodType,
    aiAssistedReview,
  });
  redirect("/today");
}

async function setPriority(formData: FormData) {
  "use server";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await ensureLearner(user.id, user.email ?? null);
  if (!learner) throw new Error("Learner profile not found.");
  await setLearnerActivityPriority({
    authUserId: user.id,
    learnerId: learner.id,
    activityId: String(formData.get("activityId") ?? ""),
    priority: Number(formData.get("priority")),
  });
  redirect("/today");
}

export default async function TodayPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const learner = await ensureLearner(user.id, user.email ?? null);
  if (!learner) redirect("/learn");

  // Learner local date in their timezone, not server UTC.
  let todayKey = new Date().toISOString().slice(0, 10);
  try {
    const notifPrefs = await getNotificationPreferences(user.id);
    todayKey = zonedParts(new Date(), notifPrefs.timezone).isoDate;
  } catch { /* fall back to UTC date */ }
  const unreadNotifications = await countUnreadNotifications(user.id).catch(() => 0);
  const [plan, recommendations, roadmaps, evidence] = await Promise.all([
    getLearnerTodayActivities(learner.id, todayKey).catch(() => ({
      today: [],
      overdue: [],
      upcoming: [],
    })),
    getReviewRecommendations(learner.id).catch(() => []),
    getLearnerRoadmaps(learner.id).catch(() => []),
    getEvidenceForLearner(learner.id).catch(() => []),
  ]);
  const roadmapId = roadmaps[0]?.id ?? "";
  let projectSummary = { monthly: 0, weekly: 0, capstones: 0 };
  if (roadmapId) {
    try {
      const projects = await getLearnerProjectRecords(learner.id, roadmapId);
      projectSummary = {
        monthly: projects.monthly.length,
        weekly: projects.weekly.length,
        capstones: projects.capstones.length,
      };
    } catch (error) {
      console.error("Project summary unavailable", error);
    }
  }
  const evidenceGapIds = new Set(
    evidence
      .filter((item) => item.review_status !== "reviewed")
      .map((item) => item.activity_id),
  );
  const rankedWork = rankNextActivities(
    [...plan.overdue, ...plan.today].map((activity) => ({
      id: activity.id,
      externalActivityId: activity.external_activity_id,
      priority: activity.priority,
      scheduledDate: activity.scheduled_date,
      dueDate: activity.due_date,
      status: activity.status,
      blocked: activity.blocked,
    })),
    todayKey,
    evidenceGapIds,
  );
  const rankedWorkIds = new Set(rankedWork.map((activity) => activity.id));
  const rankedActivities = [...rankedWorkIds]
    .map((id) => [...plan.overdue, ...plan.today].find((activity) => activity.id === id))
    .filter((activity): activity is (typeof plan.today)[number] => Boolean(activity));

  return (
    <div className="container max-w-5xl py-10 sm:py-14">
      <div className="flex items-center gap-3">
        <CalendarDays className="h-7 w-7 text-primary" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Today</h1>
          <p className="text-sm text-muted-foreground">
            {new Date(`${todayKey}T12:00:00`).toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <a href="/notifications" className="rounded-md border border-white/10 px-3 py-2 text-sm text-muted-foreground hover:text-foreground">{unreadNotifications} unread</a>
          <span className="rounded-md border border-white/10 px-3 py-2 text-sm text-muted-foreground">{recommendations.length} pending reviews</span>
        </div>
      </div>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <Card className="card-surface"><CardContent className="p-5"><p className="text-2xl font-semibold">{plan.today.length}</p><p className="text-xs text-muted-foreground">Due today</p></CardContent></Card>
        <Card className="card-surface"><CardContent className="p-5"><p className="text-2xl font-semibold">{plan.overdue.length}</p><p className="text-xs text-muted-foreground">Overdue</p></CardContent></Card>
        <Card className="card-surface"><CardContent className="p-5"><p className="text-2xl font-semibold">{plan.upcoming.length}</p><p className="text-xs text-muted-foreground">Upcoming</p></CardContent></Card>
      </div>

      {recommendations.length > 0 ? (
        <Card className="card-surface mt-6 border-amber-400/20">
          <CardHeader className="pb-3"><CardTitle className="text-sm">Recommended next actions</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {recommendations.slice(0, 5).map((recommendation) => (
              <div key={String(recommendation.id)} className="rounded-lg border border-amber-400/20 p-3">
                <p className="text-sm font-medium">{String(recommendation.title)}</p>
                {recommendation.description ? <p className="mt-1 text-xs text-muted-foreground">{String(recommendation.description)}</p> : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <Card className="card-surface mt-6">
        <CardHeader className="pb-3"><CardTitle className="text-sm">Priority work</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="outline">{projectSummary.monthly} monthly projects</Badge>
            <Badge variant="outline">{projectSummary.weekly} weekly projects</Badge>
            <Badge variant="outline">{projectSummary.capstones} capstones</Badge>
          </div>
          {rankedActivities.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No work is due today or overdue.</p>
          ) : rankedActivities.map((activity) => (
            <div key={activity.id} className="rounded-lg border border-white/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{activity.title}</p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <Clock3 className="h-3.5 w-3.5" />
                    {activity.activity_type} · {activity.estimated_minutes} min · priority {activity.priority}
                  </p>
                </div>
                <Badge variant={activity.blocked ? "destructive" : "outline"}>
                  {activity.blocked ? "Blocked" : activity.status}
                </Badge>
              </div>
              {activity.description ? <p className="mt-2 text-sm text-muted-foreground">{activity.description}</p> : null}
              {activity.weekly_project ? (
                <div className="mt-2 text-xs text-muted-foreground">
                  <p>Advances weekly project: {activity.weekly_project.title}</p>
                  {activity.weekly_project.monthly_project ? (
                    <p>Monthly outcome: {activity.weekly_project.monthly_project.title}</p>
                  ) : null}
                  {activity.weekly_project.capstone_project ? (
                    <p>Capstone: {activity.weekly_project.capstone_project.title}</p>
                  ) : null}
                </div>
              ) : null}
              {activity.blocked_reason ? (
                <p className="mt-2 flex items-center gap-2 text-xs text-amber-300">
                  <AlertCircle className="h-3.5 w-3.5" /> {activity.blocked_reason}
                </p>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <form action={updateStatus}>
                  <input type="hidden" name="roadmapId" value={roadmapId} />
                  <input type="hidden" name="activityId" value={activity.id} />
                  <input type="hidden" name="status" value={activity.status === "completed" ? "planned" : "completed"} />
                  <Button type="submit" size="sm" variant={activity.status === "completed" ? "outline" : "default"}>
                    {activity.status === "completed" ? "Mark planned" : "Mark complete"}
                  </Button>
                </form>
                <form action={setBlocker} className="flex gap-2">
                  <input type="hidden" name="activityId" value={activity.id} />
                  <input type="hidden" name="blocked" value={activity.blocked ? "false" : "true"} />
                  {activity.blocked ? null : (
                    <Input name="reason" placeholder="Blocker reason" className="h-9 w-44 text-xs" />
                  )}
                  <Button type="submit" size="sm" variant="outline">
                    {activity.blocked ? "Unblock" : "Mark blocked"}
                  </Button>
                </form>
                <form action={setPriority} className="flex gap-2">
                  <input type="hidden" name="activityId" value={activity.id} />
                  <Label htmlFor={`priority-${activity.id}`} className="sr-only">Priority</Label>
                  <select
                    id={`priority-${activity.id}`}
                    name="priority"
                    defaultValue={String(activity.priority)}
                    className="h-9 rounded-md border border-white/10 bg-background px-2 text-xs"
                  >
                    <option value="1">Priority 1</option>
                    <option value="2">Priority 2</option>
                    <option value="3">Priority 3</option>
                  </select>
                  <Button type="submit" size="sm" variant="ghost">Set</Button>
                </form>
              </div>
              <form action={reschedule} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="activityId" value={activity.id} />
                <Input name="scheduledDate" type="date" defaultValue={todayKey} className="h-9 w-40 text-xs" />
                <Input name="reason" placeholder="Reschedule reason" className="h-9 min-w-44 flex-1 text-xs" required minLength={3} />
                <Button type="submit" size="sm" variant="outline">Reschedule</Button>
              </form>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-white/10 bg-card/80">
        <CardHeader>
          <CardTitle className="text-lg">Today&apos;s journal</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={addJournal} className="grid gap-2 text-sm">
            <Input name="whatILearned" placeholder="What I learned" />
            <Input name="whatIPractised" placeholder="What I practised" />
            <Input name="whatIBuilt" placeholder="What I built / produced" />
            <Input name="challenges" placeholder="Blockers / challenges" />
            <Input name="resolution" placeholder="Resolution / what changed" />
            <Input name="nextSteps" placeholder="Next steps" />
            <Button type="submit" size="sm" variant="outline" className="w-fit">Add journal entry</Button>
          </form>
        </CardContent>
      </Card>

      <Card className="border-white/10 bg-card/80">
        <CardHeader>
          <CardTitle className="text-lg">Scheduled reviews</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <form action={generateScheduledReview} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="periodType" value="weekly" />
            <label className="flex items-center gap-1 text-xs text-muted-foreground"><input type="checkbox" name="aiAssistedReview" /> AI-assisted</label>
            <Button type="submit" size="sm" variant="outline">Generate last week&apos;s review</Button>
          </form>
          <form action={generateScheduledReview} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="periodType" value="monthly" />
            <label className="flex items-center gap-1 text-xs text-muted-foreground"><input type="checkbox" name="aiAssistedReview" /> AI-assisted</label>
            <Button type="submit" size="sm" variant="outline">Generate last month&apos;s review</Button>
          </form>
          <p className="w-full text-xs text-muted-foreground">
            Deterministic review from your recorded activities, execution logs and evidence. Not AI-assisted; not mentor verification. Duplicate periods are rejected.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
