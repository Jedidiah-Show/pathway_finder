import { synthesizeReview, type ReviewActivityRecord, type ReviewEvidenceRecord, type ReviewExecutionRecord } from "../reviews/synthesize";
import { synthesizePeriodReview, type ReviewObjective } from "../reviews/period";
import { createAiProvider, runAiTask, type AiProvider } from "./provider";
import {
  acceptanceCriteriaOutput,
  breakDownOutput,
  explainActivityOutput,
  recommendationsOutput,
  recurringBlockersOutput,
  scheduleAdjustmentsOutput,
  summarizeExecutionOutput,
  reviewNarrativeOutput,
  type ReviewNarrativeOutput,
  type AcceptanceCriteriaOutput,
  type BreakDownOutput,
  type ExplainActivityOutput,
  type RecommendationsOutput,
  type RecurringBlockersOutput,
  type ScheduleAdjustmentsOutput,
  type SummarizeExecutionOutput,
} from "./schema";
import type { AiActivityContext, AiExecutionContext, AiLabel } from "./types";

const LABEL = { aiGeneratedAssistance: true as const, formallyVerified: false as const };

function labeled<T>(output: T, source: "ai" | "deterministic_fallback"): T & AiLabel {
  return { ...output, ...LABEL, source };
}

export class AiAssistant {
  constructor(private readonly provider: AiProvider = createAiProvider()) {}

  /** Explain a single daily activity using only provided context. */
  async explainActivity(activity: AiActivityContext): Promise<ExplainActivityOutput & AiLabel> {
    const { output, source } = await runAiTask<ExplainActivityOutput>({
      provider: this.provider,
      task: "explain_activity",
      context: activity,
      schema: explainActivityOutput,
      fallback: () => ({
        explanation: activity.description?.trim() || `Practise the skills required for "${activity.title}".`,
        whyItMatters: activity.projectTitle
          ? `Contributes to ${activity.projectTitle}.`
          : "Builds a competency on your roadmap.",
        suggestedFirstStep: activity.estimatedMinutes
          ? `Begin with a ${activity.estimatedMinutes}-minute focused session.`
          : "Begin with a short focused session.",
        acceptanceCriteria: activity.acceptanceCriteria ?? [],
      }),
    });
    return labeled(output, source);
  }

  /** Break an activity into manageable steps. */
  async breakDownActivity(activity: AiActivityContext): Promise<BreakDownOutput & AiLabel> {
    const { output, source } = await runAiTask<BreakDownOutput>({
      provider: this.provider,
      task: "break_down_activity",
      context: activity,
      schema: breakDownOutput,
      fallback: () => ({
        steps: [
          `Clarify the goal of "${activity.title}".`,
          ...(activity.acceptanceCriteria?.length ? [`Review acceptance criteria: ${activity.acceptanceCriteria.join("; ")}.`] : []),
          "Do a short first pass.",
          "Check progress against acceptance criteria.",
          "Record work, time spent and any blockers; submit evidence.",
        ],
      }),
    });
    return labeled(output, source);
  }

  /** Explain acceptance criteria in plain language. */
  async explainAcceptanceCriteria(activity: AiActivityContext): Promise<AcceptanceCriteriaOutput & AiLabel> {
    const criteria = activity.acceptanceCriteria ?? [];
    const { output, source } = await runAiTask<AcceptanceCriteriaOutput>({
      provider: this.provider,
      task: "explain_acceptance_criteria",
      context: activity,
      schema: acceptanceCriteriaOutput,
      fallback: () => ({
        criteria: criteria.map((criterion) => ({
          criterion,
          meaning: `You must demonstrate: ${criterion}`,
          howToEvidence: "Submit work or a link showing this criterion is met; a mentor can verify.",
        })),
      }),
    });
    return labeled(output, source);
  }

  /** Summarize recorded execution for a period. Grounded only in inputs. */
  async summarizeExecution(executions: AiExecutionContext[]): Promise<SummarizeExecutionOutput & AiLabel> {
    const { output, source } = await runAiTask<SummarizeExecutionOutput>({
      provider: this.provider,
      task: "summarize_execution",
      context: { executions },
      schema: summarizeExecutionOutput,
      fallback: () => {
        const timeSpentMinutes = executions.reduce((t, e) => t + (e.timeSpentMinutes ?? 0), 0);
        const blockers = executions.map((e) => e.blockers?.trim()).filter((b): b is string => Boolean(b));
        const notes = executions.map((e) => e.workSummary?.trim()).filter((w): w is string => Boolean(w));
        return {
          summary: notes.length
            ? `Recorded ${executions.length} session(s); ${timeSpentMinutes} minute(s). ${notes.slice(0, 3).join(" ")}`
            : `Recorded ${executions.length} session(s); ${timeSpentMinutes} minute(s); no work summaries recorded.`,
          timeSpentMinutes,
          blockers,
          evidenceNotes: [],
        };
      },
    });
    return labeled(output, source);
  }

  /** Identify recurring blockers from persisted records. */
  async identifyRecurringBlockers(executions: AiExecutionContext[]): Promise<RecurringBlockersOutput & AiLabel> {
    const { output, source } = await runAiTask<RecurringBlockersOutput>({
      provider: this.provider,
      task: "identify_recurring_blockers",
      context: { executions },
      schema: recurringBlockersOutput,
      fallback: () => {
        const counts = new Map<string, number>();
        for (const e of executions) {
          const key = e.blockers?.trim().toLowerCase();
          if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return {
          blockers: [...counts.entries()]
            .filter(([, count]) => count >= 1)
            .sort((a, b) => b[1] - a[1])
            .map(([pattern, occurrences]) => ({
              pattern,
              occurrences,
              suggestion: occurrences > 1
                ? "Recurring blocker — consider asking a mentor or adjusting scope."
                : "Note the blocker; resolve before dependent work.",
            })),
        };
      },
    });
    return labeled(output, source);
  }

  /** Suggest corrective actions. Suggestions only; never auto-applied. */
  async suggestCorrectiveActions(input: {
    missedObjectives?: string[];
    evidenceGaps?: string[];
    blocked?: Array<{ title: string; reason: string | null }>;
  }): Promise<RecommendationsOutput & AiLabel> {
    const { output, source } = await runAiTask<RecommendationsOutput>({
      provider: this.provider,
      task: "suggest_corrective_actions",
      context: input,
      schema: recommendationsOutput,
      fallback: () => {
        const recommendations = [
          ...(input.missedObjectives?.length ? [{
            type: "prioritize" as const,
            title: "Prioritize missed objectives",
            description: input.missedObjectives.join("; "),
            rationale: "These were scheduled in the period but not completed.",
          }] : []),
          ...(input.evidenceGaps?.length ? [{
            type: "evidence" as const,
            title: "Submit evidence for completed work",
            description: input.evidenceGaps.join("; "),
            rationale: "Completed work without reviewed evidence cannot be verified.",
          }] : []),
          ...(input.blocked?.length ? [{
            type: "mentor" as const,
            title: "Resolve blockers",
            description: input.blocked.map((b) => b.reason ?? b.title).join("; "),
            rationale: "Blocked work cannot progress until unblocked.",
          }] : []),
        ];
        return { recommendations };
      },
    });
    return labeled(output, source);
  }

  /** Suggest schedule adjustments. Suggestions only; never modifies roadmap. */
  async recommendScheduleAdjustments(activities: AiActivityContext[]): Promise<ScheduleAdjustmentsOutput & AiLabel> {
    const { output, source } = await runAiTask<ScheduleAdjustmentsOutput>({
      provider: this.provider,
      task: "recommend_schedule_adjustments",
      context: { activities },
      schema: scheduleAdjustmentsOutput,
      fallback: () => ({ adjustments: [] }),
    });
    return labeled(output, source);
  }

  /** Draft a daily review from persisted records. Facts stay deterministic; AI only adds narrative. */
  async draftDailyReview(input: {
    periodStart: string;
    periodEnd: string;
    activities: ReviewActivityRecord[];
    evidence: ReviewEvidenceRecord[];
    executions: ReviewExecutionRecord[];
  }): Promise<ReturnType<typeof synthesizeReview> & ReviewNarrativeOutput & AiLabel> {
    const base = synthesizeReview(input); // factual counts always computed, never AI-generated
    const narrative = await this.addReviewNarrative("draft_daily_review", base);
    return labeled({ ...base, ...narrative.output }, narrative.source);
  }

  /** Draft a weekly/monthly review. Facts stay deterministic; AI only adds narrative. */
  async draftWeeklyReview(input: {
    periodType: "weekly" | "monthly";
    periodStart: string;
    periodEnd: string;
    activities: ReviewActivityRecord[];
    evidence: ReviewEvidenceRecord[];
    executions: ReviewExecutionRecord[];
    objectives?: ReviewObjective[];
    verifiedActivityIds?: string[];
  }): Promise<ReturnType<typeof synthesizePeriodReview> & ReviewNarrativeOutput & AiLabel> {
    const base = synthesizePeriodReview(input); // factual counts always computed, never AI-generated
    const narrative = await this.addReviewNarrative("draft_weekly_review", base);
    return labeled({ ...base, ...narrative.output }, narrative.source);
  }

  /** Optional AI narrative layered on deterministic facts; never alters facts. */
  private async addReviewNarrative(
    task: "draft_daily_review" | "draft_weekly_review",
    base: unknown,
  ): Promise<{ output: ReviewNarrativeOutput; source: "ai" | "deterministic_fallback" }> {
    const fallbackNarrative = (): ReviewNarrativeOutput => ({
      narrativeSummary: "Deterministic review generated from your recorded activities, execution logs and evidence. AI narrative unavailable.",
      improvementSuggestions: [],
    });
    return runAiTask<ReviewNarrativeOutput>({
      provider: this.provider,
      task,
      context: base,
      schema: reviewNarrativeOutput,
      fallback: fallbackNarrative,
    });
  }
}
