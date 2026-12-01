import { describe, expect, it } from "vitest";
import { PATHWAY_BY_ID, type PathwayId } from "../assessment/pathways";
import { ANSWER_KEYS, QUESTIONS, type AnswerKey } from "../assessment/questions";
import { rankPathways, type AnswerMap } from "../assessment/scoring";
import { EXPERIENCE_LEVELS } from "../validation";
import { generateCareerRoadmap, generateRoadmapFromAssessment } from "./generate";

function answerAll(key: AnswerKey): AnswerMap {
  return Object.fromEntries(
    QUESTIONS.map((question) => [question.id, key]),
  ) as AnswerMap;
}

describe("career roadmap generation", () => {
  it("generates a knowledge milestone and a capstone milestone for a pathway", () => {
    const roadmap = generateCareerRoadmap({
      pathwayId: "BE",
      careerObjective: "Build backend services for a SaaS product.",
      experienceLevel: "complete-beginner",
    });

    expect(roadmap.status).toBe("draft");
    expect(roadmap.pathwayId).toBe("BE");
    expect(roadmap.milestones).toHaveLength(2);

    const [knowledge, capstone] = roadmap.milestones;
    expect(knowledge.periodType).toBe("programme");
    expect(knowledge.periodNumber).toBe(1);
    expect(knowledge.objectives).toEqual(PATHWAY_BY_ID.BE.learningGoals);
    expect(knowledge.activities.length).toBe(PATHWAY_BY_ID.BE.learningGoals.length);
    expect(knowledge.estimatedHours).toBeGreaterThan(0);

    expect(capstone.periodType).toBe("programme");
    expect(capstone.periodNumber).toBe(2);
    expect(capstone.activities.map((activity) => activity.activityType)).toEqual([
      "build",
      "demonstrate",
    ]);
    expect(capstone.activities.every((activity) => activity.required)).toBe(true);
  });

  it("scales learning and building effort by the learner's experience level", () => {
    const beginner = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "complete-beginner",
    });
    const experienced = generateCareerRoadmap({
      pathwayId: "FE",
      careerObjective: "Build web interfaces.",
      experienceLevel: "previous-projects",
    });

    expect(experienced.milestones[0].activities[0].estimatedMinutes).toBeLessThan(
      beginner.milestones[0].activities[0].estimatedMinutes,
    );
    expect(experienced.milestones[1].estimatedHours).toBeLessThan(
      beginner.milestones[1].estimatedHours,
    );
  });

  it("uses the documented experience level labels", () => {
    expect(EXPERIENCE_LEVELS).toHaveLength(4);
    expect(new Set(EXPERIENCE_LEVELS.map((level) => level.value)).size).toBe(4);
  });

  it("generates a roadmap from assessment answers based on the top-ranked pathway", () => {
    const answers = answerAll(ANSWER_KEYS[0]);
    const scoring = rankPathways(answers);
    const roadmap = generateRoadmapFromAssessment({
      answers,
      experienceLevel: "complete-beginner",
    });

    expect(roadmap.status).toBe("draft");
    expect(roadmap.pathwayId).toBe(scoring.leaders[0].id);
  });

  it("throws for an unknown pathway", () => {
    expect(() =>
      generateCareerRoadmap({
        pathwayId: "XX" as PathwayId,
        careerObjective: "Unknown.",
        experienceLevel: "complete-beginner",
      }),
    ).toThrowError("Unknown pathway");
  });
});
