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
