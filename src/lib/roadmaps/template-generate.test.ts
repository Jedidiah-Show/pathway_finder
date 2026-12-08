import { describe, expect, it } from "vitest";
import { roadmapHierarchySchema } from "../validation";
import { buildCompleteRoadmapHierarchy } from "./template-generate";
import { PATHWAYS, type PathwayId } from "../assessment/pathways";

describe("buildCompleteRoadmapHierarchy", () => {
  it("produces a schema-valid, complete, duration-spanning daily roadmap for every pathway", () => {
    const durationWeeks = 8;
    for (const pathway of PATHWAYS) {
      const hierarchy = buildCompleteRoadmapHierarchy({ pathwayId: pathway.id as PathwayId, durationWeeks });
      const parsed = roadmapHierarchySchema.safeParse({ templateId: crypto.randomUUID(), ...hierarchy });
      if (!parsed.success) {
        throw new Error(`${pathway.id}: ${JSON.stringify(parsed.error.issues.slice(0, 3))}`);
      }
      expect(hierarchy.dailyActivities).toHaveLength(durationWeeks * 7);
      expect(hierarchy.weeklyObjectives).toHaveLength(durationWeeks);
      expect(hierarchy.weeklyProjects).toHaveLength(durationWeeks);
      expect(hierarchy.monthlyOutcomes.length).toBeGreaterThanOrEqual(1);
      expect(hierarchy.capstone.title.length).toBeGreaterThan(0);
      expect(hierarchy.capstoneMilestones.length).toBeGreaterThan(0);
    }
  });

  it("rejects unknown pathway", () => {
    expect(() => buildCompleteRoadmapHierarchy({ pathwayId: "NOPE" as PathwayId, durationWeeks: 8 })).toThrow();
  });
});
