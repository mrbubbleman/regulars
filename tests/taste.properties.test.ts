import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { FLAVOURS } from "@/lib/flavours";
import {
  cafeKey,
  peopleByCloseness,
  groupCafes,
  suggestions,
  tasteMatch,
  tasteProfile,
  weeklyStreak,
} from "@/lib/taste";
import { cafeScores, settleRankings } from "@/lib/ranking";
import { DRINKS, VERDICTS, type Cafe, type Coffee, type Profile, type Snapshot, type Verdict } from "@/lib/types";

const PEOPLE = ["p0", "p1", "p2", "p3"];
const CAFE_IDS = ["c0", "c1", "c2", "c3", "c4", "c5"];
const PLACES = ["osm:N1", "osm:N2", null];

// Small pools on purpose: shared cafés, duplicate rows, equal names and equal timestamps have to come up often.
const coffeeArb = (people: readonly string[]) =>
  fc.record({
    userId: fc.constantFrom(...people),
    cafeId: fc.constantFrom(...CAFE_IDS),
    drink: fc.constantFrom(...DRINKS),
    flavours: fc.uniqueArray(fc.constantFrom(...FLAVOURS.slice(0, 5).map(({ id }) => id)), {
      minLength: 1,
      maxLength: 4,
    }),
    verdict: fc.constantFrom(...VERDICTS),
    note: fc.constant(""),
    photoUrl: fc.constant(null),
    hadAt: fc.integer({ min: 1, max: 4 }).map((day) => `2026-03-0${day}T09:00:00.000Z`),
  });

const coffeesArb = (people: readonly string[], maxLength: number): fc.Arbitrary<Coffee[]> =>
  fc
    .array(coffeeArb(people), { maxLength })
    .map((coffees) => coffees.map((coffee, index) => ({ ...coffee, id: `k${String(index).padStart(3, "0")}` })));

const cafesArb: fc.Arbitrary<Cafe[]> = fc.tuple(...CAFE_IDS.map(() => fc.constantFrom(...PLACES))).map((places) =>
  places.map((placeRef, index) => ({
    id: `c${index}`,
    placeRef,
    name: `Row ${index}`,
    address: null,
    lat: 51,
    lng: -2,
  })),
);

const profile = (id: string, name: string): Profile => ({
  id,
  name,
  username: `user_${id}`,
  homeCity: null,
  visibility: "public",
});

const snapshotArb: fc.Arbitrary<Snapshot> = fc
  .record({
    cafes: cafesArb,
    coffees: coffeesArb(PEOPLE, 40),
    names: fc.tuple(...PEOPLE.map(() => fc.constantFrom("Ana", "Sam"))),
  })
  .map(({ cafes, coffees, names }) => {
    const [me = profile("p0", "Ana"), ...following] = PEOPLE.map((id, index) => profile(id, names[index] ?? "Ana"));
    return {
      me,
      following,
      cafes,
      coffees,
      rankings: settleRankings([], coffees, cafes),
      followers: [],
      requests: [],
      requested: [],
      blocked: [],
      wants: [],
      likes: [],
      comments: [],
    };
  });

const shuffled = <T>(items: readonly T[]) => fc.shuffledSubarray([...items], { minLength: items.length });
const reorderedArb = snapshotArb.chain((original) =>
  fc
    .record({
      following: shuffled(original.following),
      rankings: shuffled(original.rankings),
      cafes: shuffled(original.cafes),
      coffees: shuffled(original.coffees),
    })
    .map((parts) => ({ original, reordered: { ...original, ...parts } })),
);

const keysOf = (cafes: readonly Cafe[]) => new Map(cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));

/** An independent reading of "latest verdict", by scanning rather than sorting. */
function verdictAt(coffees: readonly Coffee[], userId: string): Verdict | undefined {
  let latest: Coffee | undefined;
  for (const coffee of coffees) {
    if (coffee.userId !== userId) continue;
    if (!latest || coffee.hadAt > latest.hadAt || (coffee.hadAt === latest.hadAt && coffee.id > latest.id)) {
      latest = coffee;
    }
  }
  return latest?.verdict;
}

describe("taste engine properties", () => {
  test("output never depends on input order", async () => {
    await fc.assert(
      fc.property(reorderedArb, ({ original, reordered }) => {
        expect(groupCafes(reordered)).toEqual(groupCafes(original));
        expect(peopleByCloseness(reordered)).toEqual(peopleByCloseness(original));
        expect(suggestions(reordered)).toEqual(suggestions(original));
        expect(tasteProfile(reordered.coffees)).toEqual(tasteProfile(original.coffees));
        for (const key of keysOf(original.cafes).values()) {
          expect(cafeScores(reordered, key)).toEqual(cafeScores(original, key));
        }
      }),
      { numRuns: 500 },
    );
  });

  test("input is never changed", async () => {
    await fc.assert(
      fc.property(snapshotArb, (snapshot) => {
        const before = structuredClone(snapshot);
        groupCafes(snapshot);
        peopleByCloseness(snapshot);
        suggestions(snapshot);
        expect(snapshot).toEqual(before);
      }),
    );
  });

  test("a match reads the same from both sides", async () => {
    await fc.assert(
      fc.property(coffeesArb(["p0"], 12), coffeesArb(["p1"], 12), cafesArb, (mine, theirs, cafes) => {
        expect(tasteMatch(mine, theirs, keysOf(cafes))).toEqual(tasteMatch(theirs, mine, keysOf(cafes)));
      }),
      { numRuns: 500 },
    );
  });

  test("the band is unknown exactly when someone has fewer than three coffees", async () => {
    await fc.assert(
      fc.property(coffeesArb(["p0"], 6), coffeesArb(["p1"], 6), cafesArb, (mine, theirs, cafes) => {
        const tooFew = mine.length < 3 || theirs.length < 3;
        expect(tasteMatch(mine, theirs, keysOf(cafes)).band === "unknown").toBe(tooFew);
      }),
    );
  });

  test("percent and band never contradict each other", async () => {
    await fc.assert(
      fc.property(coffeesArb(["p0"], 12), coffeesArb(["p1"], 12), cafesArb, (mine, theirs, cafes) => {
        const { band, percent } = tasteMatch(mine, theirs, keysOf(cafes));
        if (percent === null) {
          expect(band).toBe("unknown");
          return;
        }
        expect(Number.isInteger(percent) && percent >= 0 && percent <= 100).toBe(true);
        expect(band).toBe(percent >= 70 ? "close" : percent >= 40 ? "some" : "different");
      }),
      { numRuns: 1000 },
    );
  });

  test("a streak agrees with walking back through the calendar", async () => {
    const zones = ["Europe/London", "Pacific/Auckland", "America/Los_Angeles", "Asia/Kathmandu"];
    const minute = fc.integer({ min: 0, max: 90 * 24 * 60 });
    await fc.assert(
      fc.property(
        fc.constantFrom(...zones),
        fc.constantFrom("2026-01-20", "2026-05-01", "2026-12-01"),
        fc.array(minute, { maxLength: 15 }),
        (zone, day, minutesAgo) => {
          const now = new Date(`${day}T12:00:00Z`);
          const times = minutesAgo.map((ago) => new Date(now.getTime() - ago * 60_000));
          const coffees = times.map((time, index) => ({
            id: `k${index}`,
            userId: "p0",
            cafeId: "c0",
            drink: "Filter" as const,
            flavours: ["nutty" as const],
            verdict: "back" as const,
            note: "",
            photoUrl: null,
            hadAt: time.toISOString(),
          }));
          // A different route to the same answer: name each day locally, then step back a day at a time to its Monday.
          const mondayOf = (time: Date) => {
            const local = new Date(`${time.toLocaleDateString("en-CA", { timeZone: zone })}T00:00:00Z`);
            while (local.getUTCDay() !== 1) local.setUTCDate(local.getUTCDate() - 1);
            return local;
          };
          const mondays = new Set(times.map((time) => mondayOf(time).toISOString()));
          const week = mondayOf(now);
          let expected = mondays.has(week.toISOString()) ? 1 : 0;
          for (;;) {
            week.setUTCDate(week.getUTCDate() - 7);
            if (!mondays.has(week.toISOString())) break;
            expected += 1;
          }
          expect(weeklyStreak(coffees, now, zone)).toBe(expected);
        },
      ),
      { numRuns: 300 },
    );
  });

  test("three or more go-back coffees with the same flavours are always close", async () => {
    await fc.assert(
      fc.property(coffeesArb(["p0"], 12), (coffees) => {
        fc.pre(coffees.length >= 3);
        const mine = coffees.map((coffee) => ({ ...coffee, verdict: "back" as const }));
        const theirs = mine.map((coffee) => ({ ...coffee, id: `t${coffee.id}`, userId: "p1" }));
        expect(tasteMatch(mine, theirs, new Map()).band).toBe("close");
      }),
    );
  });

  test("one shared café never changes the band", async () => {
    await fc.assert(
      fc.property(coffeesArb(["p0"], 10), coffeesArb(["p1"], 10), (mine, theirs) => {
        // Everyone at their own places, then the same coffees with one café in common.
        const apart = new Map(CAFE_IDS.map((id) => [id, id]));
        const theirsApart = theirs.map((coffee) => ({ ...coffee, cafeId: `x-${coffee.cafeId}` }));
        const theirsMeeting = theirs.map((coffee) => ({
          ...coffee,
          cafeId: coffee.cafeId === "c0" ? "c0" : `x-${coffee.cafeId}`,
        }));
        expect(tasteMatch(mine, theirsMeeting, apart).band).toBe(tasteMatch(mine, theirsApart, apart).band);
      }),
      { numRuns: 500 },
    );
  });

  test("cafés sort into agreed and disagreed by the latest verdict at their key", async () => {
    await fc.assert(
      fc.property(coffeesArb(["p0"], 12), coffeesArb(["p1"], 12), cafesArb, (mine, theirs, cafes) => {
        const keys = keysOf(cafes);
        const agreed: string[] = [];
        const disagreed: string[] = [];
        for (const key of [...new Set(keys.values())].toSorted()) {
          const mineHere = verdictAt(
            mine.filter((coffee) => keys.get(coffee.cafeId) === key),
            "p0",
          );
          const theirsHere = verdictAt(
            theirs.filter((coffee) => keys.get(coffee.cafeId) === key),
            "p1",
          );
          if (mineHere === undefined || theirsHere === undefined) continue;
          if (mineHere === theirsHere) agreed.push(key);
          else if (mineHere !== "fine" && theirsHere !== "fine") disagreed.push(key);
        }
        expect(tasteMatch(mine, theirs, keys)).toMatchObject({ agreedCafes: agreed, disagreedCafes: disagreed });
      }),
      { numRuns: 500 },
    );
  });

  test("shared flavours are ones both people went back for at least twice", async () => {
    await fc.assert(
      fc.property(coffeesArb(["p0"], 12), coffeesArb(["p1"], 12), cafesArb, (mine, theirs, cafes) => {
        for (const flavour of tasteMatch(mine, theirs, keysOf(cafes)).shared) {
          for (const coffees of [mine, theirs]) {
            const withFlavour = coffees.filter((coffee) => coffee.flavours.includes(flavour));
            const loved = withFlavour.filter((coffee) => coffee.verdict === "back").length;
            expect(loved).toBeGreaterThanOrEqual(2);
            expect(loved).toBeGreaterThan(withFlavour.filter((coffee) => coffee.verdict === "once").length);
          }
        }
      }),
    );
  });

  test("a palate sums to one, strongest first, and covers the flavours tapped", async () => {
    await fc.assert(
      fc.property(coffeesArb(PEOPLE, 30), (coffees) => {
        fc.pre(coffees.length > 0);
        const profile = tasteProfile(coffees);
        expect(profile.reduce((sum, { weight }) => sum + weight, 0)).toBeCloseTo(1, 10);
        expect(profile.map(({ weight }) => weight)).toEqual(
          profile.map(({ weight }) => weight).toSorted((a, b) => b - a),
        );
        expect(new Set(profile.map(({ id }) => id))).toEqual(new Set(coffees.flatMap(({ flavours }) => flavours)));
      }),
    );
  });

  test("every coffee lands in one group, and regulars have earned it", async () => {
    await fc.assert(
      fc.property(snapshotArb, (snapshot) => {
        const groups = groupCafes(snapshot);
        expect(new Set(groups.map(({ key }) => key)).size).toBe(groups.length);
        expect(groups.flatMap(({ coffees }) => coffees.map(({ id }) => id)).toSorted()).toEqual(
          snapshot.coffees.map(({ id }) => id).toSorted(),
        );
        for (const { coffees, regulars } of groups) {
          const earned = PEOPLE.filter(
            (id) => coffees.filter(({ userId }) => userId === id).length >= 3 && verdictAt(coffees, id) === "back",
          );
          expect(regulars.map(({ id }) => id).toSorted()).toEqual(earned);
        }
      }),
      { numRuns: 300 },
    );
  });

  test("suggestions are new to me, and every advocate would still go back", async () => {
    await fc.assert(
      fc.property(snapshotArb, (snapshot) => {
        const order = peopleByCloseness(snapshot).map(({ person }) => person.id);
        for (const { group, advocates } of suggestions(snapshot)) {
          expect(verdictAt(group.coffees, "p0")).toBeUndefined();
          expect(advocates.length).toBeGreaterThan(0);
          expect(advocates.map(({ id }) => id)).toEqual(order.filter((id) => verdictAt(group.coffees, id) === "back"));
        }
      }),
      { numRuns: 300 },
    );
  });

  test("a café everyone I follow would go back to is suggested unless I have been", async () => {
    await fc.assert(
      fc.property(snapshotArb, (snapshot) => {
        const loved = {
          ...snapshot,
          coffees: snapshot.coffees.map((coffee) => ({ ...coffee, verdict: "back" as const })),
        };
        const expected = groupCafes(loved)
          .filter(({ coffees }) => coffees.length > 0 && coffees.every(({ userId }) => userId !== "p0"))
          .map(({ key }) => key);
        expect(
          suggestions(loved)
            .map(({ group }) => group.key)
            .toSorted(),
        ).toEqual(expected.toSorted());
      }),
    );
  });
});
