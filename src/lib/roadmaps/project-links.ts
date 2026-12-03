export function groupActivityIdsByWeeklyProject(input: {
  templateId: string;
  activities: Array<{ day_number: number; objective_id: string }>;
  objectives: Array<{ id: string; week_number: number }>;
}): Map<number, string[]> {
  const weekByObjectiveId = new Map(
    input.objectives.map((objective) => [objective.id, objective.week_number]),
  );
  const grouped = new Map<number, string[]>();
  const seenActivityIds = new Set<string>();

  for (const activity of input.activities) {
    const weekNumber = weekByObjectiveId.get(activity.objective_id);
    if (weekNumber === undefined) {
      throw new Error(`Daily activity ${activity.day_number} has no matching weekly objective.`);
    }
    const activityId = `template-${input.templateId}-day-${activity.day_number}`;
    if (seenActivityIds.has(activityId)) {
      throw new Error(`Daily activity day number ${activity.day_number} is not unique.`);
    }
    seenActivityIds.add(activityId);
    grouped.set(weekNumber, [...(grouped.get(weekNumber) ?? []), activityId]);
  }

  return grouped;
}
