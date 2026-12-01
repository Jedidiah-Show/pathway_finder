import type { PathwayId } from "../assessment/pathways";

export const ROADMAP_ACTIVITY_TYPES = [
  "learn",
  "practise",
  "build",
  "demonstrate",
  "review",
] as const;

export type RoadmapActivityType = (typeof ROADMAP_ACTIVITY_TYPES)[number];

export type RoadmapPeriodType = "programme" | "monthly" | "weekly";

export interface RoadmapActivity {
  id: string;
  milestoneId: string;
  activityType: RoadmapActivityType;
  title: string;
  description: string;
  estimatedMinutes: number;
  required: boolean;
  completionCriteria: string[];
  sortOrder: number;
}

export interface RoadmapMilestone {
  id: string;
  pathwayId: PathwayId;
  periodType: RoadmapPeriodType;
  periodNumber: number;
  title: string;
  description: string;
  objectives: string[];
  expectedOutcomes: string[];
  completionCriteria: string[];
  estimatedHours: number;
  activities: RoadmapActivity[];
}

export interface CareerRoadmap {
  id: string;
  pathwayId: PathwayId;
  pathwayName: string;
  careerObjective: string;
  status: "draft";
  milestones: RoadmapMilestone[];
}
