import { describe, expect, it } from "vitest";
import { PATHWAY_IDS, PATHWAYS } from "./pathways";
import { ANSWER_KEYS, QUESTIONS, type AnswerKey } from "./questions";
import { SCORING_MAP, rankPathways, scoreAnswers, type AnswerMap } from "./scoring";

function answerAll(key: AnswerKey): AnswerMap {
  return Object.fromEntries(
    QUESTIONS.map((question) => [question.id, key]),
  ) as AnswerMap;
}

describe("assessment content", () => {
  it("contains exactly 10 questions with 4 distinct options each", () => {
    expect(QUESTIONS).toHaveLength(10);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(10);
    for (const question of QUESTIONS) {
      expect(question.options).toHaveLength(4);
      expect(question.options.map((option) => option.key)).toEqual([...ANSWER_KEYS]);
    }
  });

  it("contains exactly 13 pathways with unique ids", () => {
    expect(PATHWAYS).toHaveLength(13);
    expect(new Set(PATHWAY_IDS).size).toBe(13);
  });

  it("gives every pathway tools, learning goals and a capstone project", () => {
    for (const pathway of PATHWAYS) {
      expect(pathway.tools.length).toBeGreaterThan(0);
      expect(pathway.learningGoals.length).toBeGreaterThan(0);
      expect(pathway.capstoneProject.length).toBeGreaterThan(0);
      expect(pathway.recommendations.length).toBeGreaterThan(0);
      expect(pathway.responsibilities.length).toBeGreaterThan(0);
      expect(pathway.technicalActivities.length).toBeGreaterThan(0);
      expect(pathway.foundations.length).toBeGreaterThan(0);
      expect(pathway.mathEmphasis.length).toBeGreaterThan(0);
      expect(pathway.relatedPathways.length).toBeGreaterThan(0);
    }
  });

  it("maps every question and answer to known pathways only", () => {
    for (const question of QUESTIONS) {
      const map = SCORING_MAP[question.id];
      expect(map).toBeDefined();
      for (const key of ANSWER_KEYS) {
        const mapped = map[key];
        expect(Array.isArray(mapped)).toBe(true);
        expect(mapped.length).toBeGreaterThan(0);
        for (const id of mapped) {
          expect(PATHWAY_IDS).toContain(id);
        }
      }
    }
  });
});

describe("scoring engine", () => {
  it("awards one point per mapped pathway and is deterministic", () => {
    const inputs = answerAll("B");
    const first = scoreAnswers(inputs);
    const second = scoreAnswers({ ...inputs });
    expect(first).toEqual(second);
    expect(first.BE).toBe(10);
    expect(first.FS).toBe(10);
    expect(first.DE).toBe(4);
    expect(first.QA).toBe(2);
    expect(first.FE).toBe(1);
    expect(first.AI).toBe(1);
  });

  it("scores the all-A pattern from the published mapping", () => {
    const scores = scoreAnswers(answerAll("A"));
    expect(scores.FE).toBe(9);
    expect(scores.UX).toBe(9);
    expect(scores.MO).toBe(7);
    expect(scores.QA).toBe(2);
    expect(scores.ML).toBe(1);
    expect(scores.DS).toBe(1);
  });

  it("scores the all-C and all-D patterns from the published mapping", () => {
    const allC = scoreAnswers(answerAll("C"));
    expect(allC.ML).toBe(10);
    expect(allC.DS).toBe(10);
    expect(allC.AI).toBe(8);
    expect(allC.DA).toBe(8);
    expect(allC.DE).toBe(1);

    const allD = scoreAnswers(answerAll("D"));
    expect(allD.CP).toBe(10);
    expect(allD.CY).toBe(10);
    expect(allD.DE).toBe(6);
    expect(allD.QA).toBe(4);
  });

  it("returns all 13 pathways in descending score order", () => {
    const { ranking } = rankPathways(answerAll("B"));
    expect(ranking).toHaveLength(13);
    for (let i = 1; i < ranking.length; i += 1) {
      expect(ranking[i].score).toBeLessThanOrEqual(ranking[i - 1].score);
    }
  });

  it("shows ties instead of inventing a difference", () => {
    const result = rankPathways(answerAll("A"));
    expect(result.hasTopTie).toBe(true);
    expect(result.leaders.map((p) => p.id)).toEqual(["FE", "UX"]);
    expect(result.ranking[0].rank).toBe(1);
    expect(result.ranking[1].rank).toBe(1);
    expect(result.ranking[0].tieGroupSize).toBe(2);
    expect(result.ranking[0].isTied).toBe(true);
    expect(result.ranking[2].rank).toBe(3);
  });

  it("never treats display order as a tie-break signal", () => {
    const result = rankPathways(answerAll("D"));
    expect(result.leaders.map((p) => p.id)).toEqual(["CP", "CY"]);
    expect(result.ranking[0].score).toBe(result.ranking[1].score);
  });

  it("throws when an answer is missing", () => {
    const incomplete = { ...answerAll("A") } as Partial<AnswerMap>;
    delete incomplete.q7;
    expect(() => scoreAnswers(incomplete as AnswerMap)).toThrow("Missing answer for q7");
  });
});
