// Ordered lists of cafés, one per person and verdict. Pure: no React, I/O, clock or randomness.
import { averageScore } from "./scores";
import { cafeKey, compareText, newestFirst, peopleByCloseness, predictScore, scoresByPerson } from "./taste";
import { VERDICTS, type CafeScores, type Coffee, type Ranking, type RankStep, type Snapshot } from "./types";

export { scoresFor } from "./scores";

export function cafeScores(snapshot: Snapshot, key: string): CafeScores {
  const scores = scoresByPerson(snapshot);
  const following = snapshot.following.flatMap((person) => {
    const score = scores.get(person.id)?.get(key);
    return score === undefined ? [] : [{ score, weight: 1 }];
  });
  return {
    mine: scores.get(snapshot.me.id)?.get(key) ?? null,
    following: averageScore(following),
    predicted: predictScore(peopleByCloseness(snapshot), scores, key),
  };
}

/** Where a café goes before anyone has compared it. rankStep asks about the café at this place first. */
function middleOf(count: number): number {
  return Math.floor(count / 2);
}

/**
 * Binary search, so at most ceil(log2(n + 1)) questions. "better" means the café being placed is preferred to the
 * one it was compared with. Answers past the last question are ignored. skipTo is the middle of what is still open,
 * so stopping keeps what the answers have settled.
 */
export function rankStep(others: readonly string[], answers: readonly ("better" | "worse")[]): RankStep {
  let low = 0;
  let high = others.length;
  for (const answer of answers) {
    if (low === high) break;
    const middle = low + middleOf(high - low);
    if (answer === "better") high = middle;
    else low = middle + 1;
  }
  const middle = low + middleOf(high - low);
  const against = low < high ? others[middle] : undefined;
  return against === undefined ? { kind: "done", position: low } : { kind: "compare", against, skipTo: middle };
}

type Visit = Pick<Coffee, "id" | "userId" | "cafeId" | "verdict" | "hadAt">;

/**
 * Brings everyone's lists in line with their coffees. A café stays where it was while the latest verdict there is
 * the same, goes to the middle when it is new or the verdict changed, and leaves when its last coffee does.
 * Positions come out without gaps, and each ranking points at the row of that person's latest coffee.
 */
export function settleRankings(
  rankings: readonly Ranking[],
  coffees: readonly Visit[],
  cafes: Snapshot["cafes"],
): Ranking[] {
  const keys = new Map(cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
  const latest = new Map<string, Map<string, Visit>>();
  for (const coffee of coffees.toSorted(newestFirst)) {
    const key = keys.get(coffee.cafeId) ?? coffee.cafeId;
    const visits = latest.get(coffee.userId) ?? new Map<string, Visit>();
    latest.set(coffee.userId, visits);
    if (!visits.has(key)) visits.set(key, coffee);
  }

  return [...latest].flatMap(([userId, visits]) => {
    const before = rankings
      .filter((ranking) => ranking.userId === userId)
      .toSorted((a, b) => a.position - b.position || compareText(a.cafeId, b.cafeId));
    return VERDICTS.flatMap((verdict) => {
      const belongs = (key: string) => visits.get(key)?.verdict === verdict;
      const list = [
        ...new Set(
          before
            .filter((ranking) => ranking.verdict === verdict)
            .map((ranking) => keys.get(ranking.cafeId) ?? ranking.cafeId)
            .filter(belongs),
        ),
      ];
      const arrivals = [...visits.keys()].filter((key) => belongs(key) && !list.includes(key)).toSorted(compareText);
      for (const key of arrivals) list.splice(middleOf(list.length), 0, key);
      return list.flatMap((key, position) => {
        const visit = visits.get(key);
        return visit ? [{ userId, cafeId: visit.cafeId, verdict, position }] : [];
      });
    });
  });
}
