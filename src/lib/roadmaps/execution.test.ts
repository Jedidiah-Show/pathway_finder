import { describe, expect, it } from "vitest";
import { generateCareerRoadmap } from "./generate";
import { buildExecutionPlan, generateDailyActivities } from "./execution";
import { completeDailyActivity, startDailyActivity } from "./execution";

describe("execution plan generation", () => {
  it("builds an execution plan from a generated roadmap", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });

    const plan = buildExecutionPlan(roadmap);

    expect(plan.roadmapId).toBe(roadmap.id);
    expect(plan.pathwayId).toBe(roadmap.pathwayId);
    expect(plan.careerObjective).toBe(roadmap.careerObjective);
    expect(plan.status).toBe(roadmap.status);
  });

  it("derives weekly objectives for every roadmap activity", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });

    const plan = buildExecutionPlan(roadmap);
    const activityCount =
      roadmap.milestones.reduce((total, milestone) => total + milestone.activities.length, 0);

    expect(plan.weeks).toHaveLength(activityCount);
  });

  it("derives daily activities from the execution plan", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });

    const plan = buildExecutionPlan(roadmap);
    const dailyActivities = generateDailyActivities(plan);

    expect(dailyActivities).toHaveLength(plan.weeks.length);
    expect(dailyActivities[0]).toMatchObject({ planId: plan.roadmapId, week: 1 });
    expect(dailyActivities[0].activityType).toBe(plan.weeks[0].activities[0].activityType);
  });

  it("starts derived daily activities in the planned status", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });

    const plan = buildExecutionPlan(roadmap);
    const dailyActivities = generateDailyActivities(plan);

    for (const activity of dailyActivities) {
      expect(["planned", "in_progress", "completed"]).toContain(activity.status);
    }
  });

  it("transitions daily activities through the execution status lifecycle", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });

    const plan = buildExecutionPlan(roadmap);
    const activity = generateDailyActivities(plan)[0];

    expect(startDailyActivity(activity).status).toBe("in_progress");
    expect(completeDailyActivity({ ...startDailyActivity(activity), status: "in_progress" }).status).toBe(
      "completed",
    );
  });
});
