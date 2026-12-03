import { z } from "zod";
import { ANSWER_KEYS, QUESTION_IDS } from "./assessment/questions";

export const EXPERIENCE_LEVELS = [
  { value: "complete-beginner", label: "Complete beginner" },
  { value: "some-python", label: "Some Python knowledge" },
  { value: "basic-programming", label: "Basic programming experience" },
  { value: "previous-projects", label: "Previous project experience" },
] as const;

export const AVAILABILITY_LEVELS = [
  { value: "2-3-hours", label: "2–3 hours per day" },
  { value: "4-5-hours", label: "4–5 hours per day" },
  { value: "6-8-hours", label: "6–8 hours per day" },
  { value: "full-time", label: "Full-time" },
] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number]["value"];
export type Availability = (typeof AVAILABILITY_LEVELS)[number]["value"];

export const experienceLabel = (value: string): string =>
  EXPERIENCE_LEVELS.find((item) => item.value === value)?.label ?? value;

export const availabilityLabel = (value: string): string =>
  AVAILABILITY_LEVELS.find((item) => item.value === value)?.label ?? value;

const answerValueSchema = z.enum(ANSWER_KEYS);

export const answersSchema = z
  .object({
    q1: answerValueSchema,
    q2: answerValueSchema,
    q3: answerValueSchema,
    q4: answerValueSchema,
    q5: answerValueSchema,
    q6: answerValueSchema,
    q7: answerValueSchema,
    q8: answerValueSchema,
    q9: answerValueSchema,
    q10: answerValueSchema,
  })
  .strict();

const experienceSchema = z.enum(
  EXPERIENCE_LEVELS.map((item) => item.value) as [ExperienceLevel, ...ExperienceLevel[]],
);

const availabilitySchema = z.enum(
  AVAILABILITY_LEVELS.map((item) => item.value) as [Availability, ...Availability[]],
);

export const pathwaySelectionSchema = z.object({
  pathwayId: z.enum(["FE", "BE", "FS", "AI", "ML", "DA", "DS", "DE", "CP", "CY", "QA", "MO", "UX"]),
  reason: z.string().trim().min(3, "Describe why you selected this pathway.").max(500),
});

export const cohortSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500),
  startDate: z.string().date().optional().or(z.literal("")),
  endDate: z.string().date().optional().or(z.literal("")),
  status: z.enum(["planned", "active", "completed", "archived"]),
});

export const cohortMemberSchema = z.object({
  cohortId: z.string().uuid(),
  learnerId: z.string().uuid(),
  role: z.enum(["learner", "mentor"]),
});

export const roadmapTemplateSchema = z.object({
  pathwayId: z.enum(["FE", "BE", "FS", "AI", "ML", "DA", "DS", "DE", "CP", "CY", "QA", "MO", "UX"]),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(1000),
  targetExperienceLevel: experienceSchema,
  targetDurationWeeks: z.number().int().min(1).max(52),
  version: z.number().int().positive(),
  status: z.enum(["draft", "published", "archived"]),
});

export const roadmapAssignmentSchema = z.object({
  learnerId: z.string().uuid(),
  templateId: z.string().uuid(),
  cohortId: z.string().uuid().optional().or(z.literal("")),
  startDate: z.string().date(),
  careerObjective: z.string().trim().min(3).max(300),
});

export const roadmapHierarchySchema = z.object({
  templateId: z.string().uuid(),
  careerObjective: z.string().trim().min(3).max(300).optional(),
  competencies: z.array(z.object({
    name: z.string().trim().min(2).max(150),
    description: z.string().trim().max(1000).optional(),
  })).min(1),
  monthlyOutcomes: z.array(z.object({
    monthNumber: z.number().int().min(1).max(12),
    title: z.string().trim().min(3).max(150),
    description: z.string().trim().max(1000).optional(),
    acceptanceCriteria: z.array(z.string().trim().min(1)).min(1),
  })).min(1).refine(
    (items) => new Set(items.map((item) => item.monthNumber)).size === items.length,
    "Monthly outcome numbers must be unique.",
  ),
  monthlyProjects: z.array(z.object({
    monthNumber: z.number().int().min(1).max(12),
    title: z.string().trim().min(3).max(150),
    description: z.string().trim().max(1000).optional(),
    deliverables: z.array(z.string().trim().min(1)).min(1),
    acceptanceCriteria: z.array(z.string().trim().min(1)).min(1),
    estimatedHours: z.number().min(0).max(1000).optional(),
  })).min(1).refine(
    (items) => new Set(items.map((item) => item.monthNumber)).size === items.length,
    "Monthly project numbers must be unique.",
  ),
  weeklyObjectives: z.array(z.object({
    weekNumber: z.number().int().min(1).max(52),
    title: z.string().trim().min(3).max(150),
    description: z.string().trim().max(1000).optional(),
  })).min(1).refine(
    (items) => new Set(items.map((item) => item.weekNumber)).size === items.length,
    "Weekly objective numbers must be unique.",
  ),
  weeklyProjects: z.array(z.object({
    weekNumber: z.number().int().min(1).max(52),
    title: z.string().trim().min(3).max(150),
    description: z.string().trim().max(1000).optional(),
    deliverables: z.array(z.string().trim().min(1)).min(1),
    acceptanceCriteria: z.array(z.string().trim().min(1)).min(1),
  })).min(1).refine(
    (items) => new Set(items.map((item) => item.weekNumber)).size === items.length,
    "Weekly project numbers must be unique.",
  ),
  dailyActivities: z.array(z.object({
    dayNumber: z.number().int().min(1).max(365),
    title: z.string().trim().min(3).max(150),
    description: z.string().trim().max(1000).optional(),
    activityType: z.enum(["learn","practise","build","demonstrate","review"]),
    estimatedMinutes: z.number().int().min(0).max(1440),
  })).min(1).refine(
    (items) => new Set(items.map((item) => item.dayNumber)).size === items.length,
    "Daily activity day numbers must be unique.",
  ),
  capstone: z.object({
    title: z.string().trim().min(3).max(150),
    problemStatement: z.string().trim().min(3).max(2000),
    deliverables: z.array(z.string().trim().min(1)).min(1),
    acceptanceCriteria: z.array(z.string().trim().min(1)).min(1),
    evidenceRequirements: z.array(z.string().trim().min(1)).min(1),
  }),
  capstoneMilestones: z.array(z.object({
    milestoneNumber: z.number().int().min(1).max(52),
    title: z.string().trim().min(3).max(150),
    description: z.string().trim().max(1000).optional(),
    dueWeek: z.number().int().min(1).max(52),
    deliverables: z.array(z.string().trim().min(1)).min(1),
    acceptanceCriteria: z.array(z.string().trim().min(1)).min(1),
  })).min(1).refine(
    (items) => new Set(items.map((item) => item.milestoneNumber)).size === items.length,
    "Capstone milestone numbers must be unique.",
  ),
}).superRefine((hierarchy, context) => {
  const monthNumbers = new Set(hierarchy.monthlyOutcomes.map((item) => item.monthNumber));
  const weekNumbers = new Set(hierarchy.weeklyObjectives.map((item) => item.weekNumber));
  for (const project of hierarchy.monthlyProjects) {
    if (!monthNumbers.has(project.monthNumber)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["monthlyProjects"],
        message: `Monthly project ${project.monthNumber} has no matching outcome.`,
      });
    }
  }
  for (const objective of hierarchy.weeklyObjectives) {
    if (!monthNumbers.has(Math.ceil(objective.weekNumber / 4))) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["weeklyObjectives"],
        message: `Weekly objective ${objective.weekNumber} has no matching monthly outcome.`,
      });
    }
  }
  for (const project of hierarchy.weeklyProjects) {
    if (!weekNumbers.has(project.weekNumber)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["weeklyProjects"],
        message: `Weekly project ${project.weekNumber} has no matching objective.`,
      });
    }
  }
  for (const activity of hierarchy.dailyActivities) {
    const weekNumber = Math.ceil(activity.dayNumber / 7);
    if (!weekNumbers.has(weekNumber)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dailyActivities"],
        message: `Daily activity day ${activity.dayNumber} has no matching weekly objective.`,
      });
    }
  }
});

export const dailyExecutionSchema = z.object({
  roadmapId: z.string().uuid(),
  activityId: z.string().min(3).max(200),
  executionDate: z.string().date(),
  timeSpentMinutes: z.number().int().min(0).max(1440),
  workSummary: z.string().trim().min(3).max(2000),
  blockers: z.string().trim().max(1000),
  evidenceReference: z.string().trim().max(500).optional().or(z.literal("")),
});

export const reviewSchema = z.object({
  learnerId: z.string().uuid(),
  activityId: z.string().max(200).optional().or(z.literal("")),
  reviewType: z.enum([
    "daily_self_review",
    "weekly_self_review",
    "weekly_mentor_review",
    "monthly_review",
    "midpoint_review",
    "final_review",
    "peer_review",
  ]),
  periodStart: z.string().date().optional().or(z.literal("")),
  periodEnd: z.string().date().optional().or(z.literal("")),
  strengths: z.string().trim().max(2000),
  weaknesses: z.string().trim().max(2000),
  blockers: z.string().trim().max(2000),
  actionItems: z.string().trim().max(2000),
  overallFeedback: z.string().trim().max(3000),
});

export const improvementActionSchema = z.object({
  learnerId: z.string().uuid(),
  reviewId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(2000),
  dueDate: z.string().date().optional().or(z.literal("")),
});

export const teamProjectSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000),
  objectives: z.string().trim().max(2000),
});

export const rescheduleSchema = z.object({
  activityId: z.string().uuid(),
  scheduledDate: z.string().date(),
  reason: z.string().trim().min(3).max(500),
});

export const recommendationActionSchema = z.object({
  recommendationId: z.string().uuid(),
  status: z.enum(["accepted", "dismissed", "converted"]),
  scheduledDate: z.string().date().optional().or(z.literal("")),
});

export const projectEvidenceSchema = z.object({
  roadmapId: z.string().uuid(),
  projectType: z.enum(["weekly", "monthly", "capstone", "capstone_milestone"]),
  projectId: z.string().uuid(),
  evidenceType: z.enum(["github_repository", "deployed_application", "document", "screenshot", "other"]),
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(2000),
  externalUrl: z.string().trim().url().refine(
    (value) => /^https?:\/\//i.test(value),
    "Evidence URL must use HTTP or HTTPS.",
  ),
});

export const projectReviewSchema = z.object({
  learnerId: z.string().uuid(),
  projectType: z.enum(["weekly", "monthly", "capstone", "capstone_milestone"]),
  projectId: z.string().uuid(),
  status: z.enum(["reviewed", "requires_improvement", "verified"]),
  strengths: z.string().trim().max(2000),
  weaknesses: z.string().trim().max(2000),
  blockers: z.string().trim().max(2000),
  overallFeedback: z.string().trim().min(10).max(3000),
  actionItems: z.string().trim().max(2000),
  criterionResults: z.array(z.string().trim().min(1).max(500)).max(30),
});

export const registrationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(100, "Name is too long."),
  experienceLevel: experienceSchema,
  availability: availabilitySchema,
});

export const submissionSchema = registrationSchema.extend({
  answers: answersSchema,
});

export type SubmissionInput = z.infer<typeof submissionSchema>;

export function missingQuestionIds(
  answers: Partial<Record<(typeof QUESTION_IDS)[number], string>>,
): string[] {
  return QUESTION_IDS.filter((id) => !answers[id]);
}
