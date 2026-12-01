import type { CareerRoadmap, RoadmapMilestone } from "./types";

export interface WeeklyObjective {
  week: number;
  milestoneId: string;
  milestoneTitle: string;
  title: string;
  description: string;
  activities: RoadmapMilestone["activities"];
}

/**
 * Derive weekly execution objectives from a generated career roadmap.
 *
 * The first planning increment maps each roadmap activity onto a sequential
 * weekly objective. Milestone-aware scheduling (effort-based week allocation,
 * capacity handling, rescheduling) arrives with the execution planner.
 */
export function generateWeeklyObjectives(roadmap: CareerRoadmap): WeeklyObjective[] {
  const objectives: WeeklyObjective[] = [];
  let week = 0;

  for (const milestone of roadmap.milestones) {
    for (const activity of milestone.activities) {
      week += 1;
      objectives.push({
        week,
        milestoneId: milestone.id,
        milestoneTitle: milestone.title,
        title: activity.title,
        description: activity.description,
        activities: [activity],
      });
    }
  }

  return objectives;
}
