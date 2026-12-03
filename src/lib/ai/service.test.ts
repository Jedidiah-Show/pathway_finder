import { describe, expect, it } from "vitest";
import { z } from "zod";
import { NoopAiProvider, runAiTask, type AiProvider } from "./provider";
import { AiAssistant } from "./service";

class StubProvider implements AiProvider {
  readonly name = "stub";
  constructor(private readonly payload: unknown) {}
  async complete(): Promise<unknown> { return this.payload; }
}

class NarrativeProvider implements AiProvider {
  readonly name = "narrative";
  async complete(): Promise<unknown> {
    return { narrativeSummary: "AI narrative.", improvementSuggestions: ["Do X"], generatedSummary: { completedCount: 999 }, formallyVerified: true };
  }
}

class ThrowingProvider implements AiProvider {
  readonly name = "throwing";
  async complete(): Promise<unknown> { throw new Error("boom"); }
}

describe("runAiTask", () => {
  const schema = z.object({ value: z.string() });

  it("uses provider output when it validates", async () => {
    const result = await runAiTask({
      provider: new StubProvider({ value: "ai" }),
      task: "explain_activity",
      context: {},
      schema,
      fallback: () => ({ value: "fallback" }),
    });
    expect(result).toEqual({ output: { value: "ai" }, source: "ai" });
  });

  it("falls back on invalid provider output", async () => {
    const result = await runAiTask({
      provider: new StubProvider({ value: 123 }),
      task: "explain_activity",
      context: {},
      schema,
      fallback: () => ({ value: "fallback" }),
    });
    expect(result).toEqual({ output: { value: "fallback" }, source: "deterministic_fallback" });
  });

  it("falls back when provider throws", async () => {
    const result = await runAiTask({
      provider: new ThrowingProvider(),
      task: "explain_activity",
      context: {},
      schema,
      fallback: () => ({ value: "fallback" }),
    });
    expect(result.source).toBe("deterministic_fallback");
  });

  it("noop provider always defers to fallback", async () => {
    const result = await runAiTask({
      provider: new NoopAiProvider(),
      task: "explain_activity",
      context: {},
      schema,
      fallback: () => ({ value: "fallback" }),
    });
    expect(result.source).toBe("deterministic_fallback");
  });
});

describe("AiAssistant honesty", () => {
  it("always labels output as assistance, never verification", async () => {
    const assistant = new AiAssistant(new NoopAiProvider());
    const explained = await assistant.explainActivity({ title: "Build a CLI", acceptanceCriteria: ["Runs"] });
    expect(explained.aiGeneratedAssistance).toBe(true);
    expect(explained.formallyVerified).toBe(false);
    expect(explained.source).toBe("deterministic_fallback");
  });

  it("cannot be made to mark work verified by provider output", async () => {
    const malicious = new StubProvider({
      explanation: "x", whyItMatters: "x", suggestedFirstStep: "x", acceptanceCriteria: [],
      formallyVerified: true, aiGeneratedAssistance: false, verified: true,
    });
    const assistant = new AiAssistant(malicious);
    const result = await assistant.explainActivity({ title: "X" });
    expect(result.formallyVerified).toBe(false);
    expect(result.aiGeneratedAssistance).toBe(true);
  });

  it("explainActivity fallback is grounded in provided context only", async () => {
    const assistant = new AiAssistant(new NoopAiProvider());
    const result = await assistant.explainActivity({ title: "Write tests", acceptanceCriteria: ["All tests pass"] });
    expect(result.acceptanceCriteria).toEqual(["All tests pass"]);
    expect(result.explanation.toLowerCase()).toContain("write tests");
  });

  it("summarizeExecution does not invent work", async () => {
    const assistant = new AiAssistant(new NoopAiProvider());
    const result = await assistant.summarizeExecution([{ timeSpentMinutes: 30, workSummary: null, blockers: null }]);
    expect(result.timeSpentMinutes).toBe(30);
    expect(result.summary).not.toContain("completed");
    expect(result.formallyVerified).toBe(false);
  });

  it("suggestCorrectiveActions derives only from provided gaps", async () => {
    const assistant = new AiAssistant(new NoopAiProvider());
    const result = await assistant.suggestCorrectiveActions({ missedObjectives: ["A"], evidenceGaps: ["B"] });
    const types = result.recommendations.map((r) => r.type);
    expect(types).toContain("prioritize");
    expect(types).toContain("evidence");
    expect(result.formallyVerified).toBe(false);
  });

  it("draftWeeklyReview keeps factual counts deterministic; AI only adds narrative", async () => {
    const assistant = new AiAssistant(new NarrativeProvider());
    const result = await assistant.draftWeeklyReview({
      periodType: "weekly",
      periodStart: "2026-11-30",
      periodEnd: "2026-12-06",
      activities: [{ id: "a1", title: "X", scheduledDate: "2026-12-01", status: "completed", blocked: false, blockedReason: null }],
      evidence: [],
      executions: [],
    });
    expect(result.source).toBe("ai"); // narrative validated
    expect(result.narrativeSummary).toBe("AI narrative.");
    expect(result.generatedSummary.completedCount).toBe(1); // NOT 999 from provider
    expect(result.formallyVerified).toBe(false); // cannot be injected
    expect(result.aiGeneratedAssistance).toBe(true);
  });

  it("draftWeeklyReview is deterministic fallback, not AI-certified", async () => {
    const assistant = new AiAssistant(new NoopAiProvider());
    const result = await assistant.draftWeeklyReview({
      periodType: "weekly",
      periodStart: "2026-11-30",
      periodEnd: "2026-12-06",
      activities: [{ id: "a1", title: "X", scheduledDate: "2026-12-01", status: "completed", blocked: false, blockedReason: null }],
      evidence: [],
      executions: [],
    });
    expect(result.source).toBe("deterministic_fallback");
    expect(result.formallyVerified).toBe(false);
    expect(result.generatedSummary.completedCount).toBe(1);
  });
});
