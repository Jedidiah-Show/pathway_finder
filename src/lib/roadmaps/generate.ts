import { PATHWAY_BY_ID, type PathwayDefinition, type PathwayId } from "../assessment/pathways";
import { rankPathways, type AnswerMap } from "../assessment/scoring";
import { buildExecutionPlan, generateDailyActivities, type DailyActivity, type ExecutionPlan } from "./execution";
import { generateWeeklyObjectives, type WeeklyObjective } from "./schedule";
import type { ExperienceLevel } from "../validation";
import type { CareerRoadmap, RoadmapMilestone } from "./types";

const MINUTES_PER_HOUR = 60;

const LEARNING_MINUTES_BY_EXPERIENCE: Record<ExperienceLevel, number> = {
  "complete-beginner": 90,
  "some-python": 75,
  "basic-programming": 60,
  "previous-projects": 45,
};

const BUILDING_MINUTES_BY_EXPERIENCE: Record<ExperienceLevel, number> = {
  "complete-beginner": 180,
  "some-python": 150,
  "basic-programming": 120,
  "previous-projects": 90,
};

const toHours = (minutes: number): number => Math.round((minutes / MINUTES_PER_HOUR) * 10) / 10;

export interface RoadmapInput {
  pathwayId: PathwayId;
  careerObjective: string;
  experienceLevel: ExperienceLevel;
}

export interface RoadmapFromAssessmentInput {
  answers: AnswerMap;
  experienceLevel: ExperienceLevel;
  careerObjective?: string;
}

export interface PersistedCareerRoadmap extends CareerRoadmap {
  weeks: WeeklyObjective[];
  dailyActivities: DailyActivity[];
}

/**
 * Build the persisted learner roadmap snapshot: the generated roadmap plus its
 * derived execution layers (weekly objectives and daily activities).
 */
export function buildPersistedCareerRoadmap(roadmap: CareerRoadmap): PersistedCareerRoadmap {
  const executionPlan: ExecutionPlan = buildExecutionPlan(roadmap);
  return {
    ...roadmap,
    weeks: generateWeeklyObjectives(roadmap),
    dailyActivities: generateDailyActivities(executionPlan),
  };
}

/**
 * Generate a personalised roadmap from an assessment submission: the top
 * ranked pathway becomes the roadmap focus and the learner's experience level
 * personalises the generated activities.
 */
export function generateRoadmapFromAssessment(input: RoadmapFromAssessmentInput): CareerRoadmap {
  const { leaders } = rankPathways(input.answers);
  const leader = leaders[0];
  if (!leader) {
    throw new Error("Could not rank pathways from the assessment answers.");
  }

  const careerObjective = input.careerObjective?.trim() || `Pursue a career as ${leader.name}`;

  return generateCareerRoadmap({
    pathwayId: leader.id,
    careerObjective,
    experienceLevel: input.experienceLevel,
  });
}

/**
 * Generate a personalised, draft career roadmap from a pathway definition.
 *
 * Phase 1 of the roadmap engine: a pathway is translated into two programme
 * milestones — a knowledge foundation (learning activities derived from the
 * pathway's learning goals) and a capstone build (build plus demonstrate).
 *
 * This is deterministic, scoring-independent and side-effect free, so it can be
 * unit tested without a database. Persisted, versioned roadmap assignment and
 * individual adjustments arrive in later phases.
 */
export function generateCareerRoadmap(input: RoadmapInput): CareerRoadmap {
  const pathway: PathwayDefinition | undefined = PATHWAY_BY_ID[input.pathwayId];
  if (!pathway) {
    throw new Error(`Unknown pathway: ${input.pathwayId}`);
  }

  const learningMinutes = LEARNING_MINUTES_BY_EXPERIENCE[input.experienceLevel];
  const buildingMinutes = BUILDING_MINUTES_BY_EXPERIENCE[input.experienceLevel];

  const knowledgeMilestone: RoadmapMilestone = {
    id: `${pathway.id}-knowledge`,
    pathwayId: pathway.id,
    periodType: "programme",
    periodNumber: 1,
    title: `${pathway.name} — knowledge foundation`,
    description: [pathway.foundations, pathway.focus].filter(Boolean).join(" "),
    objectives: [...pathway.learningGoals],
    expectedOutcomes: [
      `Explain the core knowledge required for a ${pathway.name} career.`,
      "Apply foundational concepts through guided practice.",
    ],
    completionCriteria: ["Complete every learning goal in the knowledge foundation phase."],
    estimatedHours: toHours(learningMinutes * pathway.learningGoals.length),
    activities: pathway.learningGoals.map((goal, index) => ({
      id: `${pathway.id}-knowledge-learn-${index + 1}`,
      milestoneId: `${pathway.id}-knowledge`,
      activityType: "learn",
      title: goal,
      description: `Acquire ${goal.toLowerCase()} as part of the ${pathway.name} foundation.`,
      estimatedMinutes: learningMinutes,
      required: true,
      completionCriteria: [`Learning goal completed: ${goal}`],
      sortOrder: index + 1,
    })),
  };

  const capstoneMilestone: RoadmapMilestone = {
    id: `${pathway.id}-capstone`,
    pathwayId: pathway.id,
    periodType: "programme",
    periodNumber: 2,
    title: `${pathway.name} capstone`,
    description: pathway.capstoneProject,
    objectives: ["Design and deliver the capstone project."],
    expectedOutcomes: ["Deliver a concrete artifact that demonstrates applied competence."],
    completionCriteria: ["Capstone project delivered and evidence submitted."],
    estimatedHours: toHours(buildingMinutes),
    activities: [
      {
        id: `${pathway.id}-capstone-build`,
        milestoneId: `${pathway.id}-capstone`,
        activityType: "build",
        title: "Capstone build",
        description: `Deliver the capstone: ${pathway.capstoneProject}`,
        estimatedMinutes: buildingMinutes,
        required: true,
        completionCriteria: ["Capstone implemented."],
        sortOrder: 1,
      },
      {
        id: `${pathway.id}-capstone-demonstrate`,
        milestoneId: `${pathway.id}-capstone`,
        activityType: "demonstrate",
        title: "Capstone demonstration",
        description: "Submit evidence of the delivered capstone work.",
        estimatedMinutes: Math.max(60, Math.round(buildingMinutes / 2)),
        required: true,
        completionCriteria: ["Evidence submitted for review."],
        sortOrder: 2,
      },
    ],
  };

  return {
    id: `rm_${pathway.id}`,
    pathwayId: pathway.id,
    pathwayName: pathway.name,
    careerObjective: input.careerObjective,
    status: "draft",
    milestones: [knowledgeMilestone, capstoneMilestone],
  };
}
