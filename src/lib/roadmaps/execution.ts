import type { CareerRoadmap } from "./types";
import { generateWeeklyObjectives, type WeeklyObjective } from "./schedule";

export interface ExecutionPlan {
  roadmapId: string;
  pathwayId: string;
  careerObjective: string;
  status: "draft";
  weeks: WeeklyObjective[];
}

export interface DailyActivity {
  id: string;
  planId: string;
  week: number;
  title: string;
  description: string;
  activityType: string;
  estimatedMinutes: number;
  required: boolean;
  status: "planned" | "in_progress" | "completed";
}

export type DailyActivityStatus = DailyActivity["status"];

/**
 * Transition a derived daily activity to in progress.
 * Completed activities are terminal and cannot be restarted.
 */
export function startDailyActivity(activity: DailyActivity): DailyActivity {
  if (activity.status === "completed") return activity;
  return { ...activity, status: "in_progress" };
}

/**
 * Transition a daily activity to completed.
 */
export function completeDailyActivity(activity: DailyActivity): DailyActivity {
  if (activity.status === "completed") return activity;
  return { ...activity, status: "completed" };
}

/**
 * Build an execution plan from a generated career roadmap.
 *
 * Milestone 3 of Pathfinder 2.0 converts career roadmaps into manageable
 * execution activities: career objective -> weekly objectives -> daily
 * activities -> evidence -> review.
 */
export function buildExecutionPlan(roadmap: CareerRoadmap): ExecutionPlan {
  return {
    roadmapId: roadmap.id,
    pathwayId: roadmap.pathwayId,
    careerObjective: roadmap.careerObjective,
    status: roadmap.status,
    weeks: generateWeeklyObjectives(roadmap),
  };
}

/**
 * Derive daily execution activities from the execution plan's weekly
 * objectives. Each weekly objective becomes a daily execution activity until
 * finer-grained splitting lands with the execution planner.
 */
export function generateDailyActivities(executionPlan: ExecutionPlan): DailyActivity[] {
  return executionPlan.weeks.map((week) => {
    const activity = week.activities[0];
    return {
      id: `${executionPlan.roadmapId}-day-${week.week}`,
      planId: executionPlan.roadmapId,
      week: week.week,
      title: activity?.title ?? week.title,
      description: activity?.description ?? week.description,
      activityType: activity?.activityType ?? "learn",
      estimatedMinutes: activity?.estimatedMinutes ?? 0,
      required: activity?.required ?? true,
      status: "planned",
    };
  });
}
