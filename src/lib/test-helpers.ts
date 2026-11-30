import { QUESTIONS, type AnswerKey } from "./assessment/questions";
import type { AnswerMap } from "./assessment/scoring";

export function answerAll(key: AnswerKey): AnswerMap {
  return Object.fromEntries(QUESTIONS.map((q) => [q.id, key])) as AnswerMap;
}
