import { describe, expect, it } from "vitest";
import { generateCareerRoadmap } from "../roadmaps/generate";
import { buildExecutionPlan, generateDailyActivities } from "../roadmaps/execution";
import { calculateLearnerProgress } from "./calculate";

describe("learner progress calculation", () => {
  it("calculates completion percent from daily activities", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });
    const plan = buildExecutionPlan(roadmap);
    const activities = generateDailyActivities(plan);

    const progress = calculateLearnerProgress(activities);

    expect(progress.totalActivities).toBe(activities.length);
    expect(progress.completedActivities).toBe(0);
    expect(progress.completionPercent).toBe(0);
  });

  it("marks completed activities and updates percent", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });
    const plan = buildExecutionPlan(roadmap);
    const activities = generateDailyActivities(plan).map((activity, index) => ({
      ...activity,
      status: index < 2 ? "completed" : activity.status,
    }));

    const progress = calculateLearnerProgress(activities);

    expect(progress.completedActivities).toBe(2);
    expect(progress.completionPercent).toBe(
      Math.round((2 / activities.length) * 100),
    );
  });

  it("groups progress by week", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });
    const plan = buildExecutionPlan(roadmap);
    const activities = generateDailyActivities(plan);

    const progress = calculateLearnerProgress(activities);

    expect(progress.weeklyProgress.length).toBeGreaterThan(0);
    expect(progress.weeklyProgress[0].week).toBe(1);
    for (const week of progress.weeklyProgress) {
      expect(week.total).toBeGreaterThan(0);
      expect(week.completed).toBeGreaterThanOrEqual(0);
      expect(week.completionPercent).toBeGreaterThanOrEqual(0);
      expect(week.completionPercent).toBeLessThanOrEqual(100);
    }
  });

  it("returns zero progress for no activities", () => {
    const progress = calculateLearnerProgress([]);
    expect(progress.totalActivities).toBe(0);
    expect(progress.completionPercent).toBe(0);
    expect(progress.weeklyProgress).toEqual([]);
  });
});
