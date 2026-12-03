import type { AiTaskType } from "./types";

/** Compact schema hints appended to native-provider prompts. */
export const TASK_SCHEMA_HINTS: Record<AiTaskType, string> = {
  explain_activity: `{"explanation": string, "whyItMatters": string, "suggestedFirstStep": string, "acceptanceCriteria": string[]}`,
  break_down_activity: `{"steps": string[]}`,
  explain_acceptance_criteria: `{"criteria": [{"criterion": string, "meaning": string, "howToEvidence": string}]}`,
  summarize_execution: `{"summary": string, "timeSpentMinutes": number, "blockers": string[], "evidenceNotes": string[]}`,
  identify_recurring_blockers: `{"blockers": [{"pattern": string, "occurrences": number, "suggestion": string}]}`,
  draft_daily_review: `{"narrativeSummary": string, "improvementSuggestions": string[]}`,
  draft_weekly_review: `{"narrativeSummary": string, "improvementSuggestions": string[]}`,
  suggest_corrective_actions: `{"recommendations": [{"type": "continue"|"prioritize"|"corrective"|"reschedule"|"mentor"|"evidence", "title": string, "description": string, "rationale": string}]}`,
  recommend_schedule_adjustments: `{"adjustments": [{"activityId": string|null, "title": string, "suggestedDate": "YYYY-MM-DD"|null, "reason": string}]}`,
};

export function systemPromptFor(task: AiTaskType): string {
  return [
    "You are Pathfinder's AI assistance layer for career execution.",
    "Use ONLY the provided context. Never invent completed work, evidence, or results.",
    "Never claim to have inspected external repositories, applications or documents you were not given.",
    "Never mark anything verified, accepted, or complete. You are assistance, not certification.",
    "Respond with ONLY a single JSON object matching this schema (no markdown, no prose):",
    TASK_SCHEMA_HINTS[task],
  ].join("\n");
}
