import { describe, expect, it } from "vitest";
import { canVerifyProject } from "./review";

describe("project verification readiness", () => {
  const acceptanceCriteria = ["Working application", "Automated tests"];

  it("requires submitted evidence and all acceptance criteria", () => {
    expect(canVerifyProject({ acceptanceCriteria, criterionResults: acceptanceCriteria, evidenceCount: 1 })).toBe(true);
    expect(canVerifyProject({ acceptanceCriteria, criterionResults: acceptanceCriteria, evidenceCount: 0 })).toBe(false);
    expect(canVerifyProject({ acceptanceCriteria, criterionResults: [acceptanceCriteria[0]!], evidenceCount: 1 })).toBe(false);
  });

  it("rejects empty or malformed criteria and duplicate selections", () => {
    expect(canVerifyProject({ acceptanceCriteria: [], criterionResults: [], evidenceCount: 1 })).toBe(false);
    expect(canVerifyProject({ acceptanceCriteria: ["Good", 3], criterionResults: ["Good"], evidenceCount: 1 })).toBe(false);
    expect(canVerifyProject({ acceptanceCriteria, criterionResults: [...acceptanceCriteria, acceptanceCriteria[0]!], evidenceCount: 1 })).toBe(false);
  });
});
