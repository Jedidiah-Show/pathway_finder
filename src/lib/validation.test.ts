import { describe, expect, it } from "vitest";
import { answerAll } from "./test-helpers";
import {
  answersSchema,
  cohortMemberSchema,
  cohortSchema,
  dailyExecutionSchema,
  improvementActionSchema,
  pathwaySelectionSchema,
  reviewSchema,
  roadmapAssignmentSchema,
  roadmapHierarchySchema,
  roadmapTemplateSchema,
  rescheduleSchema,
  recommendationActionSchema,
  projectEvidenceSchema,
  projectReviewSchema,
  submissionSchema,
  teamProjectSchema,
} from "./validation";

describe("submission validation", () => {
  it("accepts a complete, valid submission", () => {
    const parsed = submissionSchema.safeParse({
      fullName: "  Ada Lovelace  ",
      experienceLevel: "some-python",
      availability: "4-5-hours",
      answers: answerAll("B"),
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.fullName).toBe("Ada Lovelace");
  });

  it("rejects missing, extra and invalid answers", () => {
    const incomplete = { ...answerAll("A") } as Record<string, string>;
    delete incomplete.q10;
    expect(answersSchema.safeParse(incomplete).success).toBe(false);

    expect(answersSchema.safeParse({ ...answerAll("A"), q11: "A" }).success).toBe(false);
    expect(answersSchema.safeParse({ ...answerAll("A"), q1: "E" }).success).toBe(false);
  });

  it("rejects unknown experience, availability and short names", () => {
    expect(
      submissionSchema.safeParse({
        fullName: "A",
        experienceLevel: "wizard",
        availability: "4-5-hours",
        answers: answerAll("A"),
      }).success,
    ).toBe(false);

    expect(
      submissionSchema.safeParse({
        fullName: "Ada Lovelace",
        experienceLevel: "beginner",
        availability: "2-3-hours",
        answers: answerAll("A"),
      }).success,
    ).toBe(false);
  });

  it("accepts and rejects pathway confirmation inputs", () => {
    expect(
      pathwaySelectionSchema.safeParse({
        pathwayId: "FE",
        reason: "I enjoy building accessible interfaces.",
      }).success,
    ).toBe(true);

    expect(
      pathwaySelectionSchema.safeParse({
        pathwayId: "UNKNOWN",
        reason: "x",
      }).success,
    ).toBe(false);
  });

  it("validates cohort and membership inputs", () => {
    expect(
      cohortSchema.safeParse({
        name: "Engineering Workation",
        description: "Eight-week programme",
        startDate: "2026-12-01",
        endDate: "2027-01-26",
        status: "active",
      }).success,
    ).toBe(true);

    expect(
      cohortMemberSchema.safeParse({
        cohortId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        learnerId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        role: "administrator",
      }).success,
    ).toBe(false);
  });

  it("validates roadmap template inputs", () => {
    expect(
      roadmapTemplateSchema.safeParse({
        pathwayId: "FE",
        title: "Frontend foundations",
        description: "Eight-week frontend roadmap",
        targetExperienceLevel: "complete-beginner",
        targetDurationWeeks: 8,
        version: 1,
        status: "published",
      }).success,
    ).toBe(true);

    expect(
      roadmapTemplateSchema.safeParse({
        pathwayId: "FE",
        title: "Frontend foundations",
        description: "",
        targetExperienceLevel: "complete-beginner",
        targetDurationWeeks: 53,
        version: 1,
        status: "draft",
      }).success,
    ).toBe(false);
  });

  it("validates roadmap assignment inputs", () => {
    expect(
      roadmapAssignmentSchema.safeParse({
        learnerId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        templateId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        cohortId: "",
        startDate: "2026-12-01",
        careerObjective: "Become a frontend engineer",
      }).success,
    ).toBe(true);

    expect(
      roadmapAssignmentSchema.safeParse({
        learnerId: "not-a-uuid",
        templateId: "not-a-uuid",
        startDate: "2026-12-01",
        careerObjective: "x",
      }).success,
    ).toBe(false);
  });

  it("validates complete roadmap hierarchy authoring", () => {
    expect(
      roadmapHierarchySchema.safeParse({
        templateId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        careerObjective: "Become a frontend engineer",
        competencies: [{ name: "Accessible interfaces", description: "Build accessible UI." }],
        monthlyOutcomes: [{
          monthNumber: 1,
          title: "Frontend foundations",
          acceptanceCriteria: ["Responsive interface delivered"],
        }],
        monthlyProjects: [{
          monthNumber: 1,
          title: "Responsive web portfolio",
          deliverables: ["Deployed application"],
          acceptanceCriteria: ["Works on mobile"],
        }],
        weeklyObjectives: [{ weekNumber: 1, title: "Build semantic pages" }],
        weeklyProjects: [{
          weekNumber: 1,
          title: "Accessible landing page",
          deliverables: ["Repository"],
          acceptanceCriteria: ["Keyboard accessible"],
        }],
        dailyActivities: [{
          dayNumber: 1,
          title: "Build a semantic page",
          activityType: "build",
          estimatedMinutes: 90,
        }],
        capstone: {
          title: "Frontend portfolio",
          problemStatement: "Build a demonstrable portfolio application.",
          deliverables: ["Deployed application", "Repository"],
          acceptanceCriteria: ["Application is deployed"],
          evidenceRequirements: ["Public deployment URL"],
        },
        capstoneMilestones: [{
          milestoneNumber: 1,
          title: "Project proposal",
          dueWeek: 1,
          deliverables: ["Proposal document"],
          acceptanceCriteria: ["Problem and scope are explicit"],
        }],
      }).success,
    ).toBe(true);
  });

  it("rejects repeated roadmap hierarchy numbers that make project links ambiguous", () => {
    const hierarchy = {
      templateId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
      competencies: [{ name: "Frontend foundations" }],
      monthlyOutcomes: [
        { monthNumber: 1, title: "Month one", acceptanceCriteria: ["Outcome"] },
      ],
      monthlyProjects: [
        { monthNumber: 1, title: "Project one", deliverables: ["App"], acceptanceCriteria: ["Works"] },
      ],
      weeklyObjectives: [
        { weekNumber: 1, title: "Week one" },
      ],
      weeklyProjects: [
        { weekNumber: 1, title: "Weekly project", deliverables: ["Page"], acceptanceCriteria: ["Works"] },
      ],
      dailyActivities: [
        { dayNumber: 1, title: "Build page", activityType: "build", estimatedMinutes: 60 },
      ],
      capstone: {
        title: "Capstone project",
        problemStatement: "Build a portfolio.",
        deliverables: ["Application"],
        acceptanceCriteria: ["Deployed"],
        evidenceRequirements: ["URL"],
      },
      capstoneMilestones: [
        { milestoneNumber: 1, title: "Proposal", dueWeek: 1, deliverables: ["Document"], acceptanceCriteria: ["Scope set"] },
      ],
    };

    expect(roadmapHierarchySchema.safeParse({
      ...hierarchy,
      dailyActivities: [...hierarchy.dailyActivities, hierarchy.dailyActivities[0]],
    }).success).toBe(false);
    expect(roadmapHierarchySchema.safeParse({
      ...hierarchy,
      weeklyObjectives: [...hierarchy.weeklyObjectives, { weekNumber: 1, title: "Duplicate week" }],
    }).success).toBe(false);
    expect(roadmapHierarchySchema.safeParse({
      ...hierarchy,
      dailyActivities: [{ ...hierarchy.dailyActivities[0], dayNumber: 8 }],
    }).success).toBe(false);
  });

  it("validates daily execution logs", () => {
    expect(
      dailyExecutionSchema.safeParse({
        roadmapId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        activityId: "rm_FE-day-1",
        executionDate: "2026-12-02",
        timeSpentMinutes: 90,
        workSummary: "Practised semantic HTML and accessibility.",
        blockers: "",
        evidenceReference: "",
      }).success,
    ).toBe(true);

    expect(
      dailyExecutionSchema.safeParse({
        roadmapId: "bad",
        activityId: "",
        executionDate: "bad",
        timeSpentMinutes: -1,
        workSummary: "",
        blockers: "",
      }).success,
    ).toBe(false);
  });

  it("validates reviews and improvement actions", () => {
    expect(
      reviewSchema.safeParse({
        learnerId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        reviewType: "weekly_mentor_review",
        strengths: "Good consistency.",
        weaknesses: "Needs stronger testing.",
        blockers: "",
        actionItems: "Add a test suite.",
        overallFeedback: "Solid progress with a clear next step.",
      }).success,
    ).toBe(true);

    expect(
      improvementActionSchema.safeParse({
        learnerId: "not-a-uuid",
        title: "x",
        description: "",
      }).success,
    ).toBe(false);
  });

  it("validates team project inputs", () => {
    expect(
      teamProjectSchema.safeParse({
        title: "Cross-pathway product",
        description: "Build a complete application.",
        objectives: "Ship frontend, backend and deployment.",
      }).success,
    ).toBe(true);
    expect(
      teamProjectSchema.safeParse({ title: "A", description: "", objectives: "" }).success,
    ).toBe(false);
  });

  it("validates activity rescheduling", () => {
    expect(
      rescheduleSchema.safeParse({
        activityId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        scheduledDate: "2026-12-03",
        reason: "Needed more time after work.",
      }).success,
    ).toBe(true);
    expect(
      rescheduleSchema.safeParse({
        activityId: "bad",
        scheduledDate: "bad",
        reason: "x",
      }).success,
    ).toBe(false);
  });

  it("validates review recommendation actions", () => {
    expect(
      recommendationActionSchema.safeParse({
        recommendationId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        status: "converted",
        scheduledDate: "2026-12-03",
      }).success,
    ).toBe(true);
    expect(
      recommendationActionSchema.safeParse({
        recommendationId: "bad",
        status: "deleted",
        scheduledDate: "",
      }).success,
    ).toBe(false);
  });

  it("validates project evidence submissions", () => {
    expect(
      projectEvidenceSchema.safeParse({
        roadmapId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        projectType: "weekly",
        projectId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        evidenceType: "github_repository",
        title: "Weekly project repository",
        description: "Repository with the weekly deliverable.",
        externalUrl: "https://github.com/example/project",
      }).success,
    ).toBe(true);
    expect(
      projectEvidenceSchema.safeParse({
        roadmapId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        projectType: "capstone_milestone",
        projectId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        evidenceType: "document",
        title: "Milestone evidence",
        description: "",
        externalUrl: "https://example.com/milestone",
      }).success,
    ).toBe(true);
    expect(
      projectEvidenceSchema.safeParse({
        roadmapId: "bad",
        projectType: "unknown",
        projectId: "bad",
        evidenceType: "unknown",
        title: "x",
        description: "",
      }).success,
    ).toBe(false);
    expect(
      projectEvidenceSchema.safeParse({
        roadmapId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        projectType: "weekly",
        projectId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        evidenceType: "other",
        title: "Evidence without a reference",
        description: "",
        externalUrl: "",
      }).success,
    ).toBe(false);
    expect(
      projectEvidenceSchema.safeParse({
        roadmapId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        projectType: "team",
        projectId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
        evidenceType: "document",
        title: "Team project artifact",
        description: "",
        externalUrl: "",
      }).success,
    ).toBe(false);
  });

  it("validates structured mentor project reviews", () => {
    expect(projectReviewSchema.safeParse({
      learnerId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
      projectType: "capstone",
      projectId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
      status: "verified",
      strengths: "Clear delivery.",
      weaknesses: "",
      blockers: "",
      overallFeedback: "Strong work with thoughtful testing.",
      actionItems: "Add deployment notes.",
      criterionResults: ["Working application", "Automated tests"],
    }).success).toBe(true);
    expect(projectReviewSchema.safeParse({
      learnerId: "7ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
      projectType: "team",
      projectId: "8ddc4de2-bec2-4c78-b4ef-58d6a4dc1a64",
      status: "verified",
      strengths: "",
      weaknesses: "",
      blockers: "",
      overallFeedback: "",
      actionItems: "",
      criterionResults: [],
    }).success).toBe(false);
  });
});
