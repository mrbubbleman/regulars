// The arithmetic of scores, apart from both ranking.ts and taste.ts because each needs it and one needs the other.
import { SCORES_FROM, VERDICTS, type Ranking, type ScoreFrom, type Verdict } from "./types";

/** In tenths, so every step is whole: 31 scores from 10.0 down to 7.0, then 30 each. */
const RANGES: Record<Verdict, { top: number; steps: number }> = {
  back: { top: 100, steps: 31 },
  fine: { top: 69, steps: 30 },
  once: { top: 39, steps: 30 },
};

/**
 * Splits the verdict's range into equal shares, one per café, and scores each café at the middle of its share.
 *
 * One café alone therefore sits mid-range (8.5): a single favourite has not beaten anything yet. The ends are earned,
 * with 10.0 appearing from 16 cafés. Scores differ until there are more cafés than scores, and from there ties are
 * spread evenly down the list.
 */
function scoreAt(verdict: Verdict, index: number, count: number): number {
  const { top, steps } = RANGES[verdict];
  return (top - Math.floor(((2 * index + 1) * steps) / (2 * count))) / 10;
}

/** By café id. Null until this person has ranked SCORES_FROM cafés. */
export function scoresFor(rankings: readonly Ranking[], userId: string): ReadonlyMap<string, number> | null {
  const mine = rankings.filter((ranking) => ranking.userId === userId);
  if (mine.length < SCORES_FROM) return null;
  const scores = new Map<string, number>();
  for (const verdict of VERDICTS) {
    const list = mine
      .filter((ranking) => ranking.verdict === verdict)
      .toSorted((a, b) => a.position - b.position || (a.cafeId < b.cafeId ? -1 : 1));
    list.forEach(({ cafeId }, index) => scores.set(cafeId, scoreAt(verdict, index, list.length)));
  }
  return scores;
}

/** Weights must be whole, which keeps the sum exact and so independent of input order. Null when there is nobody. */
export function averageScore(opinions: readonly { score: number; weight: number }[]): ScoreFrom | null {
  if (opinions.length === 0) return null;
  let total = 0;
  let weights = 0;
  for (const { score, weight } of opinions) {
    total += Math.round(score * 10) * weight;
    weights += weight;
  }
  return { score: Math.round(total / weights) / 10, people: opinions.length };
}
