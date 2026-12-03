export interface ReviewActivityRecord {
  id: string;
  title: string;
  scheduledDate: string | null;
  status: string;
  blocked: boolean;
  blockedReason: string | null;
  /** Optional link to a project/objective (e.g. learner_weekly_projects.id). */
  projectId?: string | null;
}

export interface ReviewEvidenceRecord {
  activityId: string;
  status: string;
}

export interface ReviewExecutionRecord {
  activityId: string | null;
  workSummary: string | null;
  blockers: string | null;
  timeSpentMinutes: number;
}

export function synthesizeReview(input: {
  periodStart: string;
  periodEnd: string;
  activities: ReviewActivityRecord[];
  evidence: ReviewEvidenceRecord[];
  executions: ReviewExecutionRecord[];
}) {
  const completedIds = new Set(
    input.activities
      .filter((activity) => activity.status === "completed" || activity.status === "verified")
      .map((activity) => activity.id),
  );
  const evidencedIds = new Set(
    input.evidence
      .filter((item) => item.status === "reviewed" || item.status === "requires_improvement")
      .map((item) => item.activityId),
  );
  const executedIds = new Set(
    input.executions
      .map((item) => item.activityId)
      .filter((id): id is string => Boolean(id)),
  );

  const missedObjectives = input.activities
    .filter((activity) =>
      activity.scheduledDate &&
      activity.scheduledDate >= input.periodStart &&
      activity.scheduledDate <= input.periodEnd &&
      !completedIds.has(activity.id),
    )
    .map((activity) => activity.title);

  const evidenceGaps = input.activities
    .filter((activity) => completedIds.has(activity.id) && !evidencedIds.has(activity.id))
    .map((activity) => activity.title);

  const blocked = input.activities
    .filter((activity) => activity.blocked)
    .map((activity) => ({
      title: activity.title,
      reason: activity.blockedReason,
    }));

  const completedCount = completedIds.size;
  const timeSpent = input.executions.reduce(
    (total, record) => total + record.timeSpentMinutes,
    0,
  );

  const recommendations = [
    ...(missedObjectives.length
      ? [{ type: "prioritize", title: "Prioritize missed objectives", description: missedObjectives.join("; ") }]
      : []),
    ...(evidenceGaps.length
      ? [{ type: "evidence", title: "Submit evidence for completed work", description: evidenceGaps.join("; ") }]
      : []),
    ...(blocked.length
      ? [{ type: "mentor", title: "Resolve blockers", description: blocked.map((item) => item.reason ?? item.title).join("; ") }]
      : []),
  ];

  return {
    generatedSummary: {
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      plannedCount: input.activities.length,
      completedCount,
      executedCount: executedIds.size,
      timeSpentMinutes: timeSpent,
    },
    missedObjectives,
    evidenceGaps,
    blocked,
    recommendations,
  };
}
