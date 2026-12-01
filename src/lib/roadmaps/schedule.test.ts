import { describe, expect, it } from "vitest";
import { generateCareerRoadmap } from "./generate";
import { generateWeeklyObjectives } from "./schedule";

describe("weekly objective generation", () => {
  it("derives one weekly objective per roadmap activity", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "BE",
      careerObjective: "Build backend services.",
      experienceLevel: "complete-beginner",
    });

    const objectives = generateWeeklyObjectives(roadmap);
    const activityCount =
      roadmap.milestones.reduce((total, milestone) => total + milestone.activities.length, 0);

    expect(objectives).toHaveLength(activityCount);
    expect(objectives[0]).toMatchObject({ week: 1, milestoneId: "BE-knowledge" });
    expect(objectives[objectives.length - 1]).toMatchObject({ week: activityCount });
  });

  it("returns no objectives for an empty roadmap", () => {
    expect(
      generateWeeklyObjectives({
        id: "rm_empty",
        pathwayId: "FE",
        pathwayName: "Frontend Engineering",
        careerObjective: "None",
        status: "draft",
        milestones: [],
      }),
    ).toEqual([]);
  });
});
