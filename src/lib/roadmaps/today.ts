export interface TodayActivityLike {
  scheduledDate: string | null;
  dueDate: string | null;
  status: string;
}

export function groupTodayActivities<T extends TodayActivityLike>(
  activities: T[],
  date: string,
) {
  const active = activities.filter(
    (activity) => activity.status !== "completed" && activity.status !== "verified",
  );
  return {
    today: active.filter((activity) => (activity.scheduledDate ?? activity.dueDate) === date),
    overdue: active.filter((activity) => {
      const scheduled = activity.scheduledDate ?? activity.dueDate;
      return Boolean(scheduled && scheduled < date);
    }),
    upcoming: active.filter((activity) => {
      const scheduled = activity.scheduledDate ?? activity.dueDate;
      return Boolean(scheduled && scheduled > date);
    }),
  };
}

export function missingDependencies(
  dependencyIds: readonly string[],
  activities: ReadonlyArray<{ id: string; status: string }>,
): string[] {
  const complete = new Set(
    activities
      .filter((activity) => activity.status === "completed" || activity.status === "verified")
      .map((activity) => activity.id),
  );
  return dependencyIds.filter((id) => !complete.has(id));
}

export function rankNextActivities<
  T extends {
    id: string;
    priority: number;
    scheduledDate: string | null;
    dueDate: string | null;
    status: string;
    blocked: boolean;
    /** activity_evidence keys on external_activity_id; match either identifier. */
    externalActivityId?: string | null;
  }
>(activities: T[], today: string, evidenceGapIds: ReadonlySet<string> = new Set()) {
  return [...activities]
    .filter((activity) => activity.status !== "completed" && activity.status !== "verified")
    .sort((a, b) => {
      const aScheduled = a.scheduledDate ?? a.dueDate;
      const bScheduled = b.scheduledDate ?? b.dueDate;
      const score = (activity: typeof a) => {
        const scheduled = activity.scheduledDate ?? activity.dueDate;
        let value = activity.priority;
        if (activity.blocked) value -= 2;
        if (scheduled && scheduled < today) value -= 2;
        if (scheduled === today) value -= 1;
        if (evidenceGapIds.has(activity.id)) value -= 1;
        if (activity.externalActivityId && evidenceGapIds.has(activity.externalActivityId)) value -= 1;
        return value;
      };
      const result = score(a) - score(b);
      if (result !== 0) return result;
      if (aScheduled && bScheduled) return aScheduled.localeCompare(bScheduled);
      return 0;
    });
}
