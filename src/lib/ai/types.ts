export const AI_TASK_TYPES = [
  "explain_activity",
  "break_down_activity",
  "explain_acceptance_criteria",
  "summarize_execution",
  "identify_recurring_blockers",
  "draft_daily_review",
  "draft_weekly_review",
  "suggest_corrective_actions",
  "recommend_schedule_adjustments",
] as const;

export type AiTaskType = (typeof AI_TASK_TYPES)[number];

/** Minimum authorized context — only what's needed, nothing sensitive. */
export interface AiActivityContext {
  id?: string | null;
  title: string;
  description?: string | null;
  activityType?: string | null;
  estimatedMinutes?: number | null;
  acceptanceCriteria?: string[];
  projectTitle?: string | null;
  scheduledDate?: string | null;
}

export interface AiExecutionContext {
  activityId?: string | null;
  workSummary?: string | null;
  blockers?: string | null;
  timeSpentMinutes?: number | null;
}

export type AiRecommendationType = "continue" | "prioritize" | "corrective" | "reschedule" | "mentor" | "evidence";

export interface AiRecommendation {
  type: AiRecommendationType;
  title: string;
  description: string;
  rationale: string;
}

/** Every AI output is labelled assistance, never certification/verification. */
export interface AiLabel {
  aiGeneratedAssistance: true;
  formallyVerified: false;
  source: "ai" | "deterministic_fallback";
}
