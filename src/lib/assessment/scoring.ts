import {
  PATHWAY_BY_ID,
  PATHWAYS,
  type PathwayId,
} from "./pathways";
import {
  QUESTIONS,
  type AnswerKey,
  type QuestionId,
} from "./questions";

export type AnswerMap = Record<QuestionId, AnswerKey>;

/**
 * Single source of truth for answer-to-pathway scoring.
 * One selected answer awards one point to every pathway listed here.
 */
export const SCORING_MAP: Readonly<
  Record<QuestionId, Record<AnswerKey, readonly PathwayId[]>>
> = {
  q1: {
    A: ["FE", "UX", "MO"],
    B: ["BE", "FS", "DE"],
    C: ["AI", "ML", "DS"],
    D: ["CP", "CY", "DE"],
  },
  q2: {
    A: ["FE", "UX", "QA"],
    B: ["BE", "FS"],
    C: ["DA", "DS", "ML", "DE"],
    D: ["CP", "CY", "QA"],
  },
  q3: {
    A: ["FE", "UX", "MO"],
    B: ["BE", "FS", "DE"],
    C: ["AI", "ML", "DA", "DS"],
    D: ["CP", "CY", "DE"],
  },
  q4: {
    A: ["FE", "UX", "MO"],
    B: ["BE", "FS", "QA"],
    C: ["DA", "DS", "ML", "AI"],
    D: ["CP", "CY", "QA"],
  },
  q5: {
    A: ["FE", "UX", "MO"],
    B: ["BE", "FS"],
    C: ["AI", "ML", "DS"],
    D: ["CP", "CY", "DE"],
  },
  q6: {
    A: ["FE", "UX", "MO"],
    B: ["BE", "FS", "DE"],
    C: ["AI", "ML", "DA", "DS"],
    D: ["CP", "CY", "DE"],
  },
  q7: {
    A: ["ML", "DS"],
    B: ["BE", "FE", "FS", "AI"],
    C: ["DA", "DS", "ML"],
    D: ["CP", "CY", "QA"],
  },
  q8: {
    A: ["FE", "UX", "MO"],
    B: ["BE", "FS"],
    C: ["AI", "ML", "DS", "DA"],
    D: ["CP", "CY", "DE"],
  },
  q9: {
    A: ["FE", "UX", "QA"],
    B: ["BE", "FS", "DE"],
    C: ["DA", "DS", "ML", "AI"],
    D: ["CP", "CY", "QA"],
  },
  q10: {
    A: ["FE", "UX", "MO"],
    B: ["BE", "FS", "QA"],
    C: ["AI", "ML", "DS", "DA"],
    D: ["CP", "CY", "DE"],
  },
};

export interface PathwayScore {
  id: PathwayId;
  name: string;
  score: number;
}

export interface RankedPathway extends PathwayScore {
  /** Competition rank: tied pathways share the same rank. */
  rank: number;
  /** Number of pathways in this score group (1 means no tie). */
  tieGroupSize: number;
  /** True when at least one other pathway has the same score. */
  isTied: boolean;
}

export interface ScoringResult {
  /** All 13 pathways, ranked highest score first. */
  ranking: RankedPathway[];
  /** Raw points, keyed by pathway id. */
  scores: Record<PathwayId, number>;
  /** Highest-scoring pathways (all pathways tied at the top are included). */
  leaders: RankedPathway[];
  /** True when the leader position is shared. */
  hasTopTie: boolean;
}

/**
 * Deterministic scoring engine. It never rewards a pathway for its position in
 * the list: ties keep the same rank and are flagged for the UI to explain.
 */
export function scoreAnswers(answers: AnswerMap): Record<PathwayId, number> {
  const scores = Object.fromEntries(
    PATHWAYS.map((pathway) => [pathway.id, 0]),
  ) as Record<PathwayId, number>;

  for (const question of QUESTIONS) {
    const answer = answers[question.id];
    if (!answer) {
      // Validation happens before scoring; fail loudly if it is skipped.
      throw new Error(`Missing answer for ${question.id}`);
    }
    for (const pathwayId of SCORING_MAP[question.id][answer]) {
      scores[pathwayId] += 1;
    }
  }

  return scores;
}

export function rankPathways(answers: AnswerMap): ScoringResult {
  const scores = scoreAnswers(answers);

  const sorted = [...PATHWAYS].sort((a, b) => {
    const scoreDifference = scores[b.id] - scores[a.id];
    if (scoreDifference !== 0) return scoreDifference;
    // Stable display order only. This is not a preference or a tie-break.
    return a.sortOrder - b.sortOrder;
  });

  const ranking: RankedPathway[] = [];
  sorted.forEach((pathway, index) => {
    const score = scores[pathway.id];
    const previous = index > 0 ? sorted[index - 1] : undefined;
    const sameAsPrevious = previous ? scores[previous.id] === score : false;
    const tieGroupSize = sameAsPrevious
      ? ranking[index - 1].tieGroupSize
      : countWithScore(scores, score);

    ranking.push({
      id: pathway.id,
      name: pathway.name,
      score,
      rank: sameAsPrevious ? ranking[index - 1].rank : index + 1,
      tieGroupSize,
      isTied: tieGroupSize > 1,
    });
  });

  const topScore = ranking[0]?.score ?? 0;
  const leaders = ranking.filter((pathway) => pathway.score === topScore);

  return {
    ranking,
    scores,
    leaders,
    hasTopTie: leaders.length > 1,
  };
}

function countWithScore(scores: Record<PathwayId, number>, score: number): number {
  return PATHWAYS.filter((pathway) => scores[pathway.id] === score).length;
}

/** Returns the human-readable explanation for a pathway. */
export function getPathwayFocus(id: PathwayId): string {
  return PATHWAY_BY_ID[id].focus;
}
