import {
  synthesizeReview,
  type ReviewActivityRecord,
  type ReviewEvidenceRecord,
  type ReviewExecutionRecord,
} from "./synthesize";

export type ScheduledReviewType = "weekly" | "monthly";

export interface ReviewPeriod {
  start: string;
  end: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function toUtcDate(date: string): Date {
  if (!ISO_DATE.test(date)) throw new Error(`Invalid ISO date: ${date}`);
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid ISO date: ${date}`);
  return parsed;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** ISO week containing the anchor date: Monday through Sunday (UTC). */
export function weeklyPeriod(anchorDate: string): ReviewPeriod {
  const anchor = toUtcDate(anchorDate);
  const dayOfWeek = anchor.getUTCDay(); // 0 = Sunday
  const mondayOffset = (dayOfWeek + 6) % 7;
  const start = new Date(anchor);
  start.setUTCDate(start.getUTCDate() - mondayOffset);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return { start: isoDate(start), end: isoDate(end) };
}

/** Calendar month containing the anchor date (UTC). */
export function monthlyPeriod(anchorDate: string): ReviewPeriod {
  const anchor = toUtcDate(anchorDate);
  const start = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const end = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0));
  return { start: isoDate(start), end: isoDate(end) };
}

/** The full period immediately before the period containing the anchor date. */
export function previousPeriod(periodType: ScheduledReviewType, anchorDate: string): ReviewPeriod {
  if (periodType === "weekly") {
    const current = weeklyPeriod(anchorDate);
    const before = new Date(`${current.start}T00:00:00.000Z`);
    before.setUTCDate(before.getUTCDate() - 1);
    return weeklyPeriod(isoDate(before));
  }
  const current = monthlyPeriod(anchorDate);
  const before = new Date(`${current.start}T00:00:00.000Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  return monthlyPeriod(isoDate(before));
}

export function scheduledReviewType(periodType: ScheduledReviewType): string {
  return periodType === "weekly" ? "weekly_self_review" : "monthly_review";
}

export interface ReviewObjective {
  id: string;
  title: string;
  status?: string | null;
}

export interface PeriodReview {
  periodType: ScheduledReviewType;
  periodStart: string;
  periodEnd: string;
  generatedSummary: {
    periodStart: string;
    periodEnd: string;
    periodType: ScheduledReviewType;
    plannedCount: number;
    completedCount: number;
    executedCount: number;
    timeSpentMinutes: number;
    selfReportedCount: number;
    evidenceBackedCount: number;
    mentorVerifiedCount: number;
    objectivesTotal: number;
    objectivesAchieved: number;
  };
  /** Completed work is split by evidence strength; none of these are inferred. */
  missedObjectives: string[];
  evidenceGaps: string[];
  blocked: Array<{ title: string; reason: string | null }>;
  objectivesAchieved: string[];
  objectivesMissed: string[];
  recommendations: Array<{ type: string; title: string; description: string }>;
}

const COMPLETE_STATUSES = new Set(["completed", "verified"]);
const OBJECTIVE_DONE_STATUSES = new Set(["completed", "verified"]);

function inPeriod(date: string | null, start: string, end: string): boolean {
  return Boolean(date && date >= start && date <= end);
}

/**
 * Deterministic weekly/monthly review synthesis from persisted records.
 *
 * Honesty rules:
 * - Only activities scheduled inside the explicit period are counted.
 * - Mentor verification is reported separately from learner self-reporting and
 *   evidence submission; nothing is upgraded.
 * - Objective completion is derived from persisted status or from all linked
 *   period activities being completed; it is never assumed.
 */
export function synthesizePeriodReview(input: {
  periodType: ScheduledReviewType;
  periodStart: string;
  periodEnd: string;
  activities: ReviewActivityRecord[];
  evidence: ReviewEvidenceRecord[];
  executions: ReviewExecutionRecord[];
  objectives?: ReviewObjective[];
  verifiedActivityIds?: string[];
}): PeriodReview {
  const periodActivities = input.activities.filter((activity) =>
    inPeriod(activity.scheduledDate, input.periodStart, input.periodEnd),
  );

  const base = synthesizeReview({
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    activities: periodActivities,
    evidence: input.evidence,
    executions: input.executions,
  });

  const completedIds = new Set(
    periodActivities
      .filter((activity) => COMPLETE_STATUSES.has(activity.status))
      .map((activity) => activity.id),
  );
  const verifiedIds = new Set([
    ...input.verifiedActivityIds ?? [],
    ...periodActivities.filter((activity) => activity.status === "verified").map((activity) => activity.id),
  ]);
  const evidencedIds = new Set(
    input.evidence
      .filter((item) => item.status === "reviewed" || item.status === "requires_improvement" || item.status === "verified")
      .map((item) => item.activityId),
  );

  let evidenceBackedCount = 0;
  for (const id of completedIds) {
    if (evidencedIds.has(id)) evidenceBackedCount += 1;
  }
  let mentorVerifiedCount = 0;
  for (const id of completedIds) {
    if (verifiedIds.has(id)) mentorVerifiedCount += 1;
  }

  const objectives = input.objectives ?? [];
  const activitiesByObjective = new Map<string, ReviewActivityRecord[]>();
  for (const activity of periodActivities) {
    const objectiveId = activity.projectId ?? null;
    if (!objectiveId) continue;
    activitiesByObjective.set(objectiveId, [...(activitiesByObjective.get(objectiveId) ?? []), activity]);
  }

  const objectivesAchieved: string[] = [];
  const objectivesMissed: string[] = [];
  for (const objective of objectives) {
    const linked = activitiesByObjective.get(objective.id) ?? [];
    const persistedDone = OBJECTIVE_DONE_STATUSES.has(objective.status ?? "");
    const allLinkedDone = linked.length > 0 && linked.every((activity) => COMPLETE_STATUSES.has(activity.status));
    if (persistedDone || allLinkedDone) {
      objectivesAchieved.push(objective.title);
    } else {
      objectivesMissed.push(objective.title);
    }
  }

  return {
    periodType: input.periodType,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    generatedSummary: {
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      periodType: input.periodType,
      plannedCount: base.generatedSummary.plannedCount,
      completedCount: base.generatedSummary.completedCount,
      executedCount: base.generatedSummary.executedCount,
      timeSpentMinutes: base.generatedSummary.timeSpentMinutes,
      selfReportedCount: base.generatedSummary.completedCount - mentorVerifiedCount,
      evidenceBackedCount,
      mentorVerifiedCount,
      objectivesTotal: objectives.length,
      objectivesAchieved: objectivesAchieved.length,
    },
    missedObjectives: base.missedObjectives,
    evidenceGaps: base.evidenceGaps,
    blocked: base.blocked,
    objectivesAchieved,
    objectivesMissed,
    recommendations: base.recommendations,
  };
}
