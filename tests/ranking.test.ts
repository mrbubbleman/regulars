import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { cafeScores, rankStep, scoresFor, settleRankings } from "@/lib/ranking";
import { VERDICTS, type Cafe, type Coffee, type Profile, type Ranking, type Snapshot, type Verdict } from "@/lib/types";

const RANGE = { back: [7, 10], fine: [4, 6.9], once: [1, 3.9] } as const;

function listOf(verdict: Verdict, count: number, userId = "me"): Ranking[] {
  return Array.from({ length: count }, (_, position) => ({
    userId,
    cafeId: `${verdict}-${position}`,
    verdict,
    position,
  }));
}

/** Scores down one verdict's list, padded elsewhere so that they are not hidden. */
function scoresDown(verdict: Verdict, count: number): number[] {
  const padding = listOf(verdict === "once" ? "back" : "once", 5);
  const scores = scoresFor([...listOf(verdict, count), ...padding], "me");
  return Array.from({ length: count }, (_, position) => scores?.get(`${verdict}-${position}`) ?? Number.NaN);
}

describe("scoresFor", () => {
  test("stays hidden until five cafés are ranked, counted across verdicts and for this person only", () => {
    const four = [...listOf("back", 2), ...listOf("fine", 1), ...listOf("once", 1)];
    expect(scoresFor([], "me")).toBeNull();
    expect(scoresFor([...four, ...listOf("back", 9, "tom")], "me")).toBeNull();
    expect(scoresFor([...four, ...listOf("back", 3).slice(2)], "me")?.size).toBe(5);
  });

  test("a list of one sits in the middle of its range", () => {
    expect(scoresDown("back", 1)).toEqual([8.5]);
    expect(scoresDown("fine", 1)).toEqual([5.4]);
    expect(scoresDown("once", 1)).toEqual([2.4]);
  });

  test("spreads out as the list grows, and 10 has to be earned", () => {
    expect(scoresDown("back", 3)).toEqual([9.5, 8.5, 7.5]);
    expect(scoresDown("back", 10)).toEqual([9.9, 9.6, 9.3, 9, 8.7, 8.3, 8, 7.7, 7.4, 7.1]);
    expect(scoresDown("back", 15)[0]).toBeLessThan(10);
    expect(scoresDown("back", 16)[0]).toBe(10);
  });

  test("stays in range, never rises, and only ties once there are more cafés than scores", async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...VERDICTS), fc.integer({ min: 1, max: 400 }), (verdict, count) => {
        const scores = scoresDown(verdict, count);
        const [low, high] = RANGE[verdict];
        const available = verdict === "back" ? 31 : 30;
        for (const [index, score] of scores.entries()) {
          expect(score).toBeGreaterThanOrEqual(low);
          expect(score).toBeLessThanOrEqual(high);
          expect(Number(score.toFixed(1))).toBe(score);
          const above = scores[index - 1];
          if (above !== undefined) expect(score).toBeLessThanOrEqual(above);
        }
        expect(new Set(scores).size).toBe(Math.min(count, available));
      }),
    );
  });

  test("depends on order, not on how the rows arrive", async () => {
    const rows = [...listOf("back", 6), ...listOf("fine", 3), ...listOf("once", 4)];
    const sorted = (scores: ReadonlyMap<string, number> | null) => [...(scores ?? [])].toSorted();
    await fc.assert(
      fc.property(fc.shuffledSubarray(rows, { minLength: rows.length }), (shuffled) => {
        expect(sorted(scoresFor(shuffled, "me"))).toEqual(sorted(scoresFor(rows, "me")));
      }),
    );
  });
});

describe("rankStep", () => {
  /** Answers as someone whose true order puts the café at `target`. */
  function place(others: string[], target: number) {
    const answers: ("better" | "worse")[] = [];
    let low = 0;
    let high = others.length;
    for (;;) {
      const step = rankStep(others, answers);
      if (step.kind === "done") return { position: step.position, questions: answers.length };
      const asked = others.indexOf(step.against);
      // Only asks about what is still open, and skipping lands inside it.
      expect(asked).toBeGreaterThanOrEqual(low);
      expect(asked).toBeLessThan(high);
      expect(step.skipTo).toBeGreaterThanOrEqual(low);
      expect(step.skipTo).toBeLessThanOrEqual(high);
      expect(step.skipTo).toBe(Math.floor((low + high) / 2));
      if (target <= asked) {
        answers.push("better");
        high = asked;
      } else {
        answers.push("worse");
        low = asked + 1;
      }
    }
  }

  test("an empty list needs no questions", () => {
    expect(rankStep([], [])).toEqual({ kind: "done", position: 0 });
  });

  test("better goes above, worse goes below", () => {
    expect(rankStep(["a"], [])).toEqual({ kind: "compare", against: "a", skipTo: 0 });
    expect(rankStep(["a"], ["better"])).toEqual({ kind: "done", position: 0 });
    expect(rankStep(["a"], ["worse"])).toEqual({ kind: "done", position: 1 });
  });

  test("answers left over once it is placed change nothing", () => {
    expect(rankStep(["a"], ["worse", "better", "better"])).toEqual({ kind: "done", position: 1 });
  });

  test("finds every position in lists of up to 70, within the fewest questions that can", () => {
    for (let count = 0; count <= 70; count += 1) {
      const others = Array.from({ length: count }, (_, index) => `c${index}`);
      for (let target = 0; target <= count; target += 1) {
        const { position, questions } = place(others, target);
        expect(position).toBe(target);
        expect(questions).toBeLessThanOrEqual(Math.ceil(Math.log2(count + 1)));
      }
    }
  });

  test("inserts into any hidden order", async () => {
    await fc.assert(
      fc.property(fc.uniqueArray(fc.string(), { minLength: 1, maxLength: 300 }), fc.nat(), (order, pick) => {
        const target = pick % order.length;
        const others = order.filter((_, index) => index !== target);
        const { position } = place(others, target);
        expect(others.toSpliced(position, 0, order[target] ?? "")).toEqual(order);
      }),
    );
  });
});

const CAFES: Cafe[] = ["a", "b", "c", "d", "e", "f", "a2"].map((id) => ({
  id,
  placeRef: id === "b" ? null : `osm:${id.charAt(0)}`,
  name: id,
  address: null,
  lat: 51,
  lng: -2,
}));

let made = 0;
function visit(userId: string, cafeId: string, verdict: Verdict, day = 1): Coffee {
  made += 1;
  return {
    id: `k${String(made).padStart(6, "0")}`,
    userId,
    cafeId,
    drink: "Filter",
    flavours: ["nutty"],
    verdict,
    note: "",
    photoUrl: null,
    hadAt: `2026-03-${String(day).padStart(2, "0")}T09:00:00.000Z`,
  };
}

describe("settleRankings", () => {
  const order = (rankings: Ranking[], verdict: Verdict) =>
    rankings
      .filter((ranking) => ranking.verdict === verdict)
      .toSorted((a, b) => a.position - b.position)
      .map(({ cafeId }) => cafeId);

  test("a new café goes to the middle, where the first comparison would put a skip", () => {
    const four = ["a", "b", "c", "d"].map((id) => visit("me", id, "back"));
    const before = ["d", "c", "b", "a"].map((cafeId, position): Ranking => ({
      userId: "me",
      cafeId,
      verdict: "back",
      position,
    }));
    const after = settleRankings(before, [...four, visit("me", "e", "back", 2)], CAFES);
    expect(order(after, "back")).toEqual(["d", "c", "e", "b", "a"]);
    expect(rankStep(["d", "c", "b", "a"], [])).toMatchObject({ skipTo: 2 });
  });

  test("a changed verdict moves it and closes the gap, and duplicate rows are one café", () => {
    const coffees = ["a", "b", "c"].map((id) => visit("me", id, "back"));
    const before = settleRankings([], coffees, CAFES);
    const after = settleRankings(before, [...coffees, visit("me", "a2", "once", 2)], CAFES);
    expect(order(after, "back")).toHaveLength(2);
    expect(after.filter(({ verdict }) => verdict === "back").map(({ position }) => position)).toEqual([0, 1]);
    expect(order(after, "once")).toEqual(["a2"]);
  });

  test("always complete, without gaps, and stable when nothing changed", async () => {
    const coffeeArb = fc
      .record({
        userId: fc.constantFrom("me", "tom"),
        cafeId: fc.constantFrom(...CAFES.map(({ id }) => id)),
        verdict: fc.constantFrom(...VERDICTS),
        day: fc.integer({ min: 1, max: 5 }),
      })
      .map(({ userId, cafeId, verdict, day }) => visit(userId, cafeId, verdict, day));
    const rankingArb = fc.record({
      userId: fc.constantFrom("me", "tom", "gone"),
      cafeId: fc.constantFrom(...CAFES.map(({ id }) => id)),
      verdict: fc.constantFrom(...VERDICTS),
      position: fc.integer({ min: -3, max: 9 }),
    });
    await fc.assert(
      fc.property(fc.array(coffeeArb, { maxLength: 20 }), fc.array(rankingArb, { maxLength: 10 }), (coffees, junk) => {
        const settled = settleRankings(junk, coffees, CAFES);
        const keyOf = (id: string) => (id === "a2" ? "a" : id);
        const visited = new Set(coffees.map(({ userId, cafeId }) => `${userId} ${keyOf(cafeId)}`));
        expect(settled.map(({ userId, cafeId }) => `${userId} ${keyOf(cafeId)}`).toSorted()).toEqual(
          [...visited].toSorted(),
        );
        for (const userId of ["me", "tom"]) {
          for (const verdict of VERDICTS) {
            const positions = settled
              .filter((row) => row.userId === userId && row.verdict === verdict)
              .map(({ position }) => position);
            expect(positions).toEqual(positions.map((_, index) => index));
          }
        }
        expect(settleRankings(settled, coffees, CAFES)).toEqual(settled);
      }),
      { numRuns: 500 },
    );
  });
});

describe("cafeScores", () => {
  const profile = (id: string): Profile => ({
    id,
    name: id,
    username: `user_${id}`,
    homeCity: null,
    visibility: "public",
  });

  /** Everyone goes to all six cafés. `lists` gives their order, best first, all under "back". */
  function snapshotOf(lists: Record<string, string[]>, flavours: Record<string, Coffee["flavours"]> = {}): Snapshot {
    const coffees = Object.entries(lists).flatMap(([userId, ids]) =>
      ids.map((id) => ({ ...visit(userId, id, "back"), flavours: flavours[userId] ?? ["nutty" as const] })),
    );
    const rankings = Object.entries(lists).flatMap(([userId, ids]) =>
      ids.map((cafeId, position): Ranking => ({ userId, cafeId, verdict: "back", position })),
    );
    return {
      me: profile("me"),
      following: Object.keys(lists)
        .filter((id) => id !== "me")
        .map(profile),
      cafes: CAFES,
      coffees,
      rankings,
      followers: [],
      requests: [],
      requested: [],
      blocked: [],
      wants: [],
      likes: [],
      comments: [],
    };
  }

  test("nothing to go on gives three nulls", () => {
    expect(cafeScores(snapshotOf({ me: [] }), "osm:a")).toEqual({ mine: null, following: null, predicted: null });
  });

  test("duplicate rows are one café, whichever row each person used", () => {
    const state = snapshotOf({ me: ["a", "b", "c", "d", "e"], tom: ["b", "c", "d", "e", "a2"] });
    expect(cafeScores(state, "osm:a")).toMatchObject({ mine: 9.7, following: { score: 7.3, people: 1 } });
  });

  test("averages the people I follow who have scores, and leaves me out", () => {
    const state = snapshotOf({
      me: ["c", "b", "a", "d", "e"],
      tom: ["a", "b", "c", "d", "e"],
      ana: ["b", "a", "c", "d", "e"],
      isla: ["a", "b"],
    });
    // 9.7 and 9.1. Isla has ranked too few.
    expect(cafeScores(state, "osm:a").following).toEqual({ score: 9.4, people: 2 });
  });

  test("a prediction leans towards the person whose taste is closer", () => {
    const lists = {
      me: ["c", "d", "e", "f", "b"],
      near: ["a", "b", "c", "d", "e"],
      far: ["b", "c", "d", "e", "a"],
    };
    const state = snapshotOf(lists, { far: ["smoky"] });
    const { following, predicted } = cafeScores(state, "osm:a");
    expect(following).toEqual({ score: 8.5, people: 2 });
    expect(predicted?.people).toBe(2);
    expect(predicted?.score).toBeGreaterThan(8.5);
    expect(predicted?.score).toBeLessThan(9.7);
  });

  test("someone I cannot be compared with yet counts in the average but not the prediction", () => {
    const state = snapshotOf({ me: ["b", "c"], tom: ["a", "b", "c", "d", "e"] });
    expect(cafeScores(state, "osm:a")).toEqual({ mine: null, following: { score: 9.7, people: 1 }, predicted: null });
  });
});
