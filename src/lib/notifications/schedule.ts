import { weeklyPeriod } from "../reviews/period";
import type { NotificationCandidate, NotificationPreferences } from "./types";
import { isQuietHours, normalizeHm, timeReached, zonedParts } from "./time";

export interface SchedulableActivity {
  id: string;
  title: string;
  scheduledDate: string | null; // yyyy-mm-dd (learner local / UTC date stored)
  dueDate: string | null;
  status: string;
}

export interface SchedulableProjectMilestone {
  id: string;
  title: string;
  dueDate: string | null; // yyyy-mm-dd
  status: string;
  projectTitle?: string | null;
}

const COMPLETE = new Set(["completed", "verified"]);

function nextDay(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Pure reminder generation. Given the current instant, a user's preferences
 * and persisted records, return notification candidates. Idempotency keys make
 * repeated scheduler runs safe; DB-level dedup is applied on insert.
 */
export function generateReminderCandidates(input: {
  now: Date;
  preferences: NotificationPreferences;
  userId: string;
  learnerId: string | null;
  activities: SchedulableActivity[];
  projectMilestones?: SchedulableProjectMilestone[];
}): NotificationCandidate[] {
  const prefs = input.preferences;
  const local = zonedParts(input.now, prefs.timezone);
  const quiet = isQuietHours(local.hm, normalizeHm(prefs.quietHoursStart, ""), normalizeHm(prefs.quietHoursEnd, ""));
  const candidates: NotificationCandidate[] = [];
  const base = { userId: input.userId, learnerId: input.learnerId };

  // --- Scheduled daily reminders (respect quiet hours) ---
  if (!quiet) {
    if (prefs.dailyPlanReminderEnabled) {
      candidates.push({
        ...base,
        notificationType: "daily_plan_available",
        title: "Your plan for today is ready",
        body: "Open Today to see scheduled work, projects and reviews.",
        actionUrl: "/today",
        metadata: { date: local.isoDate },
        idempotencyKey: `daily_plan_available:${input.userId}:${local.isoDate}`,
      });
    }

    if (prefs.dailyPlanReminderEnabled && timeReached(local.hm, normalizeHm(prefs.dailyPlanReminderTime, "08:00"))) {
      const scheduledToday = input.activities.filter((a) => (a.scheduledDate ?? a.dueDate) === local.isoDate && !COMPLETE.has(a.status));
      candidates.push({
        ...base,
        notificationType: "daily_plan_reminder",
        title: "Today's plan is ready",
        body: scheduledToday.length
          ? `You have ${scheduledToday.length} scheduled activit${scheduledToday.length === 1 ? "y" : "ies"} today.`
          : "Open Pathfinder to see today's priorities.",
        actionUrl: "/today",
        metadata: { date: local.isoDate, scheduledCount: scheduledToday.length },
        idempotencyKey: `daily_plan_reminder:${input.userId}:${local.isoDate}`,
      });
    }

    if (prefs.endOfDayReminderEnabled && timeReached(local.hm, normalizeHm(prefs.endOfDayReminderTime, "18:00"))) {
      candidates.push({
        ...base,
        notificationType: "end_of_day_review_due",
        title: "End-of-day review",
        body: "Record what you completed, time spent, blockers and evidence, then review your progress.",
        actionUrl: "/learn",
        metadata: { date: local.isoDate },
        idempotencyKey: `end_of_day_review_due:${input.userId}:${local.isoDate}`,
      });
    }

    if (prefs.weeklyReviewReminderEnabled &&
        local.weekday === prefs.weeklyReviewDay &&
        timeReached(local.hm, normalizeHm(prefs.weeklyReviewTime, "17:00"))) {
      const weekStart = weeklyPeriod(local.isoDate).start;
      candidates.push({
        ...base,
        notificationType: "weekly_review_due",
        title: "Weekly review due",
        body: "Generate your weekly review: objectives, project progress, evidence gaps and next-week adjustments.",
        actionUrl: "/today",
        metadata: { weekStart },
        idempotencyKey: `weekly_review_due:${input.userId}:${weekStart}`,
      });
    }

    if (prefs.monthlyReviewReminderEnabled &&
        local.day === prefs.monthlyReviewDay &&
        timeReached(local.hm, normalizeHm(prefs.monthlyReviewTime, "17:00"))) {
      const monthKey = `${local.year}-${String(local.month).padStart(2, "0")}`;
      candidates.push({
        ...base,
        notificationType: "monthly_review_due",
        title: "Monthly review due",
        body: "Generate your monthly review: outcomes, competencies, capstone progress and next-month priorities.",
        actionUrl: "/today",
        metadata: { month: monthKey },
        idempotencyKey: `monthly_review_due:${input.userId}:${monthKey}`,
      });
    }
  }

  // --- Deadline reminders from persisted activities ---
  if (prefs.deadlineRemindersEnabled && !quiet) {
    const tomorrow = nextDay(local.isoDate);
    for (const activity of input.activities) {
      if (COMPLETE.has(activity.status)) continue;
      const scheduled = activity.scheduledDate ?? activity.dueDate;
      if (!scheduled) continue;

      if (scheduled === tomorrow) {
        candidates.push({
          ...base,
          notificationType: "activity_due_soon",
          title: `Due soon: ${activity.title}`,
          body: "Scheduled for tomorrow.",
          actionUrl: "/today",
          metadata: { activityId: activity.id, scheduledDate: scheduled },
          idempotencyKey: `activity_due_soon:${activity.id}:${scheduled}`,
        });
      }

      if (scheduled < local.isoDate) {
        // Grouped overdue; avoid repeatedly reminding about the same activity.
        candidates.push({
          ...base,
          notificationType: "activity_overdue",
          title: `Overdue: ${activity.title}`,
          body: `Scheduled for ${scheduled}. Reschedule or complete it.`,
          actionUrl: "/today",
          metadata: { activityId: activity.id, scheduledDate: scheduled },
          idempotencyKey: `activity_overdue:${activity.id}`,
        });
      }
    }
  }

  // --- Project milestone due (approaching or due; not repeatedly after completion) ---
  if (prefs.projectNotificationsEnabled && !quiet) {
    const tomorrow = nextDay(local.isoDate);
    for (const milestone of input.projectMilestones ?? []) {
      if (COMPLETE.has(milestone.status)) continue;
      const due = milestone.dueDate;
      if (!due) continue;
      if (due === tomorrow || due === local.isoDate) {
        candidates.push({
          ...base,
          notificationType: "project_milestone_due",
          title: `Project milestone due: ${milestone.title}`,
          body: due === tomorrow ? "Scheduled for tomorrow." : "Scheduled for today.",
          actionUrl: "/learn",
          metadata: { milestoneId: milestone.id, dueDate: due, projectTitle: milestone.projectTitle ?? null },
          idempotencyKey: `project_milestone_due:${milestone.id}:${due}`,
        });
      }
    }
  }

  return candidates;
}

/** In-app delivery respects `inAppEnabled`. */
export function filterForInApp(candidates: NotificationCandidate[], prefs: NotificationPreferences): NotificationCandidate[] {
  return prefs.inAppEnabled ? candidates : [];
}

/** Email delivery respects `emailEnabled` + category preferences. */
export function filterForEmail(candidates: NotificationCandidate[], prefs: NotificationPreferences): NotificationCandidate[] {
  if (!prefs.emailEnabled) return [];
  return candidates.filter((c) => categoryEnabled(c.notificationType, prefs));
}

function categoryEnabled(type: string, prefs: NotificationPreferences): boolean {
  if (type.startsWith("daily_plan")) return prefs.dailyPlanReminderEnabled;
  if (type === "end_of_day_review_due") return prefs.endOfDayReminderEnabled;
  if (type === "weekly_review_due") return prefs.weeklyReviewReminderEnabled;
  if (type === "monthly_review_due") return prefs.monthlyReviewReminderEnabled;
  if (type === "activity_due_soon" || type === "activity_overdue") return prefs.deadlineRemindersEnabled;
  if (type === "mentor_feedback_received" || type === "evidence_needs_improvement" || type === "improvement_action_assigned") return prefs.mentorFeedbackEnabled;
  if (type.startsWith("project_")) return prefs.projectNotificationsEnabled;
  return true;
}

export { addDays };
