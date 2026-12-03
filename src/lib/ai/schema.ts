import { z } from "zod";

export const aiRecommendationTypeSchema = z.enum(["continue", "prioritize", "corrective", "reschedule", "mentor", "evidence"]);

export const explainActivityOutput = z.object({
  explanation: z.string().min(1).max(2000),
  whyItMatters: z.string().min(1).max(1000),
  suggestedFirstStep: z.string().min(1).max(500),
  acceptanceCriteria: z.array(z.string()).max(50),
});
export type ExplainActivityOutput = z.infer<typeof explainActivityOutput>;

export const breakDownOutput = z.object({
  steps: z.array(z.string().min(1).max(500)).min(1).max(20),
});
export type BreakDownOutput = z.infer<typeof breakDownOutput>;

export const acceptanceCriteriaOutput = z.object({
  criteria: z.array(z.object({
    criterion: z.string().min(1).max(500),
    meaning: z.string().min(1).max(500),
    howToEvidence: z.string().min(1).max(500),
  })).max(50),
});
export type AcceptanceCriteriaOutput = z.infer<typeof acceptanceCriteriaOutput>;

export const summarizeExecutionOutput = z.object({
  summary: z.string().min(1).max(2000),
  timeSpentMinutes: z.number().int().min(0),
  blockers: z.array(z.string().max(500)),
  evidenceNotes: z.array(z.string().max(500)),
});
export type SummarizeExecutionOutput = z.infer<typeof summarizeExecutionOutput>;

export const recurringBlockersOutput = z.object({
  blockers: z.array(z.object({
    pattern: z.string().min(1).max(300),
    occurrences: z.number().int().min(1),
    suggestion: z.string().min(1).max(500),
  })).max(20),
});
export type RecurringBlockersOutput = z.infer<typeof recurringBlockersOutput>;

export const recommendationsOutput = z.object({
  recommendations: z.array(z.object({
    type: aiRecommendationTypeSchema,
    title: z.string().min(1).max(150),
    description: z.string().min(1).max(1000),
    rationale: z.string().min(1).max(1000),
  })).max(20),
});
export type RecommendationsOutput = z.infer<typeof recommendationsOutput>;

export const scheduleAdjustmentsOutput = z.object({
  adjustments: z.array(z.object({
    activityId: z.string().max(200).nullable(),
    title: z.string().min(1).max(150),
    suggestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    reason: z.string().min(1).max(500),
  })).max(50),
});
export type ScheduleAdjustmentsOutput = z.infer<typeof scheduleAdjustmentsOutput>;

export const reviewNarrativeOutput = z.object({
  narrativeSummary: z.string().min(1).max(2000),
  improvementSuggestions: z.array(z.string().min(1).max(500)).max(10),
});
export type ReviewNarrativeOutput = z.infer<typeof reviewNarrativeOutput>;
