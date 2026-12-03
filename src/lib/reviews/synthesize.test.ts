import { describe, expect, it } from "vitest";
import { synthesizeReview } from "./synthesize";

describe("review synthesis", () => {
  it("derives missed objectives and evidence gaps from records", () => {
    const result = synthesizeReview({
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      activities: [
        { id: "a1", title: "Build interface", scheduledDate: "2026-12-02", status: "completed", blocked: false, blockedReason: null },
        { id: "a2", title: "Write tests", scheduledDate: "2026-12-03", status: "planned", blocked: false, blockedReason: null },
      ],
      evidence: [],
      executions: [{ activityId: "a1", workSummary: "Built interface", blockers: null, timeSpentMinutes: 90 }],
    });

    expect(result.generatedSummary.completedCount).toBe(1);
    expect(result.generatedSummary.timeSpentMinutes).toBe(90);
    expect(result.missedObjectives).toContain("Write tests");
    expect(result.evidenceGaps).toContain("Build interface");
    expect(result.recommendations.some((item) => item.type === "evidence")).toBe(true);
  });

  it("creates mentor recommendation for blocked work", () => {
    const result = synthesizeReview({
      periodStart: "2026-12-01",
      periodEnd: "2026-12-07",
      activities: [
        { id: "a1", title: "Deploy application", scheduledDate: "2026-12-04", status: "in_progress", blocked: true, blockedReason: "Missing environment variables" },
      ],
      evidence: [],
      executions: [],
    });

    expect(result.recommendations.some((item) =>
      item.type === "mentor" && item.description?.includes("Missing environment variables"),
    )).toBe(true);
  });
});
