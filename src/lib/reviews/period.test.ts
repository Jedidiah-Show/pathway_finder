import { describe, expect, it } from "vitest";
import {
  monthlyPeriod,
  previousPeriod,
  scheduledReviewType,
  synthesizePeriodReview,
  weeklyPeriod,
} from "./period";

describe("review periods", () => {
  it("computes ISO Monday–Sunday weeks", () => {
    // 2026-12-03 is a Thursday
    expect(weeklyPeriod("2026-12-03")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    // Sunday belongs to the week that started the previous Monday
    expect(weeklyPeriod("2026-12-06")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    // Monday starts a new week
    expect(weeklyPeriod("2026-12-07")).toEqual({ start: "2026-12-07", end: "2026-12-13" });
  });

  it("computes calendar months", () => {
    expect(monthlyPeriod("2026-12-03")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(monthlyPeriod("2026-02-10")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(monthlyPeriod("2024-02-10")).toEqual({ start: "2024-02-01", end: "2024-02-29" });
  });

  it("returns the full period immediately before the anchor period", () => {
    expect(previousPeriod("weekly", "2026-12-03")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
    expect(previousPeriod("monthly", "2026-12-03")).toEqual({ start: "2026-11-01", end: "2026-11-30" });
    expect(previousPeriod("monthly", "2026-01-15")).toEqual({ start: "2025-12-01", end: "2025-12-31" });
  });

  it("rejects invalid dates", () => {
    expect(() => weeklyPeriod("not-a-date")).toThrow();
    expect(() => monthlyPeriod("2026-13-01")).toThrow();
  });

  it("maps scheduled review types", () => {
    expect(scheduledReviewType("weekly")).toBe("weekly_self_review");
    expect(scheduledReviewType("monthly")).toBe("monthly_review");
  });
});

describe("synthesizePeriodReview", () => {
  const periodStart = "2026-11-30";
  const periodEnd = "2026-12-06";

  it("derives planned vs completed only from activities inside the explicit period", () => {
    const result = synthesizePeriodReview({
      periodType: "weekly",
      periodStart,
      periodEnd,
      activities: [
        { id: "a1", title: "Build interface", scheduledDate: "2026-12-02", status: "completed", blocked: false, blockedReason: null },
        { id: "a2", title: "Write tests", scheduledDate: "2026-12-03", status: "not_started", blocked: false, blockedReason: null },
        { id: "a3", title: "Old work", scheduledDate: "2026-11-20", status: "completed", blocked: false, blockedReason: null },
        { id: "a4", title: "Future work", scheduledDate: "2026-12-10", status: "not_started", blocked: false, blockedReason: null },
      ],
      evidence: [],
      executions: [{ activityId: "a1", workSummary: "Built", blockers: null, timeSpentMinutes: 120 }],
    });

    expect(result.generatedSummary.plannedCount).toBe(2);
    expect(result.generatedSummary.completedCount).toBe(1);
    expect(result.generatedSummary.executedCount).toBe(1);
    expect(result.generatedSummary.timeSpentMinutes).toBe(120);
    expect(result.missedObjectives).toEqual(["Write tests"]);
    expect(result.missedObjectives).not.toContain("Old work");
    expect(result.missedObjectives).not.toContain("Future work");
  });

  it("separates learner self-reporting, evidence submission and mentor verification", () => {
    const result = synthesizePeriodReview({
      periodType: "weekly",
      periodStart,
      periodEnd,
      activities: [
        { id: "a1", title: "A", scheduledDate: "2026-12-01", status: "completed", blocked: false, blockedReason: null },
        { id: "a2", title: "B", scheduledDate: "2026-12-01", status: "completed", blocked: false, blockedReason: null },
        { id: "a3", title: "C", scheduledDate: "2026-12-01", status: "verified", blocked: false, blockedReason: null },
      ],
      evidence: [
        { activityId: "a1", status: "reviewed" },
        { activityId: "a3", status: "reviewed" },
      ],
      executions: [],
    });

    expect(result.generatedSummary.completedCount).toBe(3);
    expect(result.generatedSummary.evidenceBackedCount).toBe(2);
    expect(result.generatedSummary.mentorVerifiedCount).toBe(1);
    expect(result.generatedSummary.selfReportedCount).toBe(2);
    // completed without reviewed evidence -> evidence gap
    expect(result.evidenceGaps).toEqual(["B"]);
  });

  it("computes objective achievement only from persisted status or completed linked work", () => {
    const result = synthesizePeriodReview({
      periodType: "weekly",
      periodStart,
      periodEnd,
      activities: [
        { id: "a1", title: "Task", scheduledDate: "2026-12-01", status: "completed", blocked: false, blockedReason: null, projectId: "obj-1" },
        { id: "a2", title: "Task", scheduledDate: "2026-12-01", status: "not_started", blocked: false, blockedReason: null, projectId: "obj-2" },
      ],
      evidence: [],
      executions: [],
      objectives: [
        { id: "obj-1", title: "Objective one" },
        { id: "obj-2", title: "Objective two" },
        { id: "obj-3", title: "Objective three", status: "completed" },
        { id: "obj-4", title: "Objective four" },
      ],
    });

    expect(result.objectivesAchieved).toEqual(["Objective one", "Objective three"]);
    expect(result.objectivesMissed).toEqual(["Objective two", "Objective four"]);
    expect(result.generatedSummary.objectivesTotal).toBe(4);
    expect(result.generatedSummary.objectivesAchieved).toBe(2);
  });

  it("surfaces blockers and corrective recommendations from records", () => {
    const result = synthesizePeriodReview({
      periodType: "monthly",
      periodStart: "2026-12-01",
      periodEnd: "2026-12-31",
      activities: [
        { id: "a1", title: "Deploy", scheduledDate: "2026-12-05", status: "in_progress", blocked: true, blockedReason: "Missing env vars" },
      ],
      evidence: [],
      executions: [],
    });

    expect(result.blocked).toEqual([{ title: "Deploy", reason: "Missing env vars" }]);
    expect(result.recommendations.some((item) => item.type === "mentor")).toBe(true);
    expect(result.recommendations.some((item) => item.type === "prioritize")).toBe(true);
  });
});
