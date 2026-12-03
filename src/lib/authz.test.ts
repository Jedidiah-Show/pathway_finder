import { describe, expect, it } from "vitest";
import { assertMentorOrAdmin, assertOwnedLearner } from "./authz";

describe("Phase 0 authorization boundaries", () => {
  it("rejects learner mutations for a mismatched form learner ID", () => {
    expect(() =>
      assertOwnedLearner("auth-a", "learner-b", "learner-a"),
    ).toThrow("Learner identity mismatch.");
  });

  it("allows learner mutations without a form learner ID", () => {
    expect(() =>
      assertOwnedLearner("auth-a", null, "learner-a"),
    ).not.toThrow();
  });

  it("rejects mentors without an active assignment", () => {
    expect(() => assertMentorOrAdmin(false, false)).toThrow(
      "Unauthorized mentor operation.",
    );
  });

  it("allows administrators and assigned mentors", () => {
    expect(() => assertMentorOrAdmin(true, false)).not.toThrow();
    expect(() => assertMentorOrAdmin(false, true)).not.toThrow();
  });
});
