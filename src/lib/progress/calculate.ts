import type { DailyActivity } from "../roadmaps/execution";

export interface WeeklyProgress {
  week: number;
  total: number;
  completed: number;
  completionPercent: number;
}

export interface LearnerProgressSummary {
  totalActivities: number;
  completedActivities: number;
  completionPercent: number;
  weeklyProgress: WeeklyProgress[];
}

/**
 * Calculate learner progress from persisted daily activities.
 *
 * Milestone 4 groundwork: progress tracking derived from persisted execution
 * records (activity statuses stored in the learner roadmap snapshot).
 */
export function calculateLearnerProgress(dailyActivities: DailyActivity[]): LearnerProgressSummary {
  const totalActivities = dailyActivities.length;
  const completedActivities = dailyActivities.filter(
    (activity) => activity.status === "completed",
  ).length;
  const completionPercent =
    totalActivities === 0 ? 0 : Math.round((completedActivities / totalActivities) * 100);

  const weeklyMap = new Map<number, { total: number; completed: number }>();
  for (const activity of dailyActivities) {
    const entry = weeklyMap.get(activity.week) ?? { total: 0, completed: 0 };
    entry.total += 1;
    if (activity.status === "completed") entry.completed += 1;
    weeklyMap.set(activity.week, entry);
  }

  const weeklyProgress: WeeklyProgress[] = Array.from(weeklyMap.entries())
    .map(([week, entry]) => ({
      week,
      total: entry.total,
      completed: entry.completed,
      completionPercent:
        entry.total === 0 ? 0 : Math.round((entry.completed / entry.total) * 100),
    }))
    .sort((a, b) => a.week - b.week);

  return {
    totalActivities,
    completedActivities,
    completionPercent,
    weeklyProgress,
  };
}
