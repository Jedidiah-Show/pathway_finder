import { z } from "zod";
import { ANSWER_KEYS, QUESTION_IDS } from "./assessment/questions";

export const EXPERIENCE_LEVELS = [
  { value: "complete-beginner", label: "Complete beginner" },
  { value: "some-python", label: "Some Python knowledge" },
  { value: "basic-programming", label: "Basic programming experience" },
  { value: "previous-projects", label: "Previous project experience" },
] as const;

export const AVAILABILITY_LEVELS = [
  { value: "2-3-hours", label: "2–3 hours per day" },
  { value: "4-5-hours", label: "4–5 hours per day" },
  { value: "6-8-hours", label: "6–8 hours per day" },
  { value: "full-time", label: "Full-time" },
] as const;

export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number]["value"];
export type Availability = (typeof AVAILABILITY_LEVELS)[number]["value"];

export const experienceLabel = (value: string): string =>
  EXPERIENCE_LEVELS.find((item) => item.value === value)?.label ?? value;

export const availabilityLabel = (value: string): string =>
  AVAILABILITY_LEVELS.find((item) => item.value === value)?.label ?? value;

const answerValueSchema = z.enum(ANSWER_KEYS);

export const answersSchema = z
  .object({
    q1: answerValueSchema,
    q2: answerValueSchema,
    q3: answerValueSchema,
    q4: answerValueSchema,
    q5: answerValueSchema,
    q6: answerValueSchema,
    q7: answerValueSchema,
    q8: answerValueSchema,
    q9: answerValueSchema,
    q10: answerValueSchema,
  })
  .strict();

const experienceSchema = z.enum(
  EXPERIENCE_LEVELS.map((item) => item.value) as [ExperienceLevel, ...ExperienceLevel[]],
);

const availabilitySchema = z.enum(
  AVAILABILITY_LEVELS.map((item) => item.value) as [Availability, ...Availability[]],
);

export const registrationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(100, "Name is too long."),
  experienceLevel: experienceSchema,
  availability: availabilitySchema,
});

export const submissionSchema = registrationSchema.extend({
  answers: answersSchema,
});

export type SubmissionInput = z.infer<typeof submissionSchema>;

export function missingQuestionIds(
  answers: Partial<Record<(typeof QUESTION_IDS)[number], string>>,
): string[] {
  return QUESTION_IDS.filter((id) => !answers[id]);
}
