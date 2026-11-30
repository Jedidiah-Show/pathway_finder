import { describe, expect, it } from "vitest";
import { answerAll } from "./test-helpers";
import { answersSchema, submissionSchema } from "./validation";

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
});
