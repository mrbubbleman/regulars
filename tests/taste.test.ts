import { describe, expect, test } from "vitest";
import type { FlavourId } from "@/lib/flavours";
import {
  cafeKey,
  peopleByCloseness,
  groupCafes,
  suggestions,
  tasteMatch,
  tasteProfile,
  weeklyStreak,
} from "@/lib/taste";
import type { Cafe, Coffee, Profile, Ranking, Snapshot, Verdict } from "@/lib/types";

const profile = (id: string, name: string): Profile => ({
  id,
  name,
  username: `user_${id}`,
  homeCity: null,
  visibility: "private",
});
const me = profile("me", "Jess");
const priya = profile("priya", "Priya");
const tom = profile("tom", "Tom");
const NO_KEYS: ReadonlyMap<string, string> = new Map();

let made = 0;
function coffee(
  userId: string,
  cafeId: string,
  flavours: FlavourId[],
  verdict: Verdict = "back",
  day = 1,
  id = `coffee-${(made += 1)}`,
): Coffee {
  const hadAt = `2026-03-${String(day).padStart(2, "0")}T09:00:00.000Z`;
  return { id, userId, cafeId, drink: "Filter", flavours, verdict, note: "", photoUrl: null, hadAt };
}

function cafe(id: string, placeRef: string | null = null): Cafe {
  return { id, placeRef, name: id, address: null, lat: 51.45, lng: -2.59 };
}

function snapshot(following: Profile[], cafes: Cafe[], coffees: Coffee[], rankings: Ranking[] = []): Snapshot {
  return {
    me,
    following,
    cafes,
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

/** Three coffees at places nobody else goes, so only flavour counts. */
function habit(userId: string, flavours: FlavourId[]): Coffee[] {
  return [1, 2, 3].map((n) => coffee(userId, `${userId}-own-${n}`, flavours));
}

function habitCafes(...userIds: string[]): Cafe[] {
  return userIds.flatMap((userId) => [1, 2, 3].map((n) => cafe(`${userId}-own-${n}`)));
}

describe("cafeKey and groupCafes", () => {
  test("a café is known by its place, or by its id when added by hand", () => {
    expect(cafeKey(cafe("a", "osm:N1"))).toBe("osm:N1");
    expect(cafeKey(cafe("a"))).toBe("a");
  });

  test("nothing in, nothing out", () => {
    expect(groupCafes(snapshot([], [], []))).toEqual([]);
  });

  test("duplicate rows become one café with everyone's coffees, newest first", () => {
    const older = coffee("me", "row-b", ["nutty"], "back", 1);
    const newer = coffee("priya", "row-a", ["nutty"], "back", 2);
    const groups = groupCafes(snapshot([priya], [cafe("row-b", "osm:N1"), cafe("row-a", "osm:N1")], [older, newer]));
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: "osm:N1", cafe: { id: "row-a" }, coffees: [newer, older] });
  });

  test("three coffees across duplicate rows make a regular, two do not", () => {
    const cafes = [cafe("row-a", "osm:N1"), cafe("row-b", "osm:N1")];
    const two = [coffee("me", "row-a", ["nutty"]), coffee("me", "row-b", ["nutty"])];
    expect(groupCafes(snapshot([], cafes, two))[0]?.regulars).toEqual([]);
    expect(groupCafes(snapshot([], cafes, [...two, coffee("me", "row-b", ["nutty"])]))[0]?.regulars).toEqual([me]);
  });

  test("a regular who has gone off the place is no longer one, however many coffees they had", () => {
    const visits = [1, 2, 3, 4].map((day) => coffee("me", "a", ["nutty"], "back", day));
    const turned = coffee("me", "a", ["nutty"], "once", 5);
    expect(groupCafes(snapshot([], [cafe("a")], visits))[0]?.regulars).toEqual([me]);
    expect(groupCafes(snapshot([], [cafe("a")], [turned, ...visits]))[0]?.regulars).toEqual([]);
  });

  test("coffees with the same timestamp are ordered by id", () => {
    const first = coffee("me", "a", ["nutty"], "back", 1, "1");
    const second = coffee("me", "a", ["nutty"], "once", 1, "2");
    for (const coffees of [
      [first, second],
      [second, first],
    ]) {
      expect(groupCafes(snapshot([], [cafe("a")], coffees))[0]?.coffees).toEqual([second, first]);
    }
  });

  test("cafés nobody has logged come last", () => {
    const groups = groupCafes(snapshot([], [cafe("empty"), cafe("a")], [coffee("me", "a", ["nutty"])]));
    expect(groups.map((group) => group.key)).toEqual(["a", "empty"]);
  });
});

describe("tasteProfile", () => {
  test("no coffees, no palate", () => {
    expect(tasteProfile([])).toEqual([]);
  });

  test("a coffee I'd go back for counts more", () => {
    const profile = tasteProfile([coffee("me", "a", ["citrus"], "once"), coffee("me", "b", ["nutty"], "back")]);
    expect(profile).toEqual([
      { id: "nutty", weight: 0.8 },
      { id: "citrus", weight: 0.2 },
    ]);
  });

  test("each coffee has the same say however many flavours were tapped", () => {
    const profile = tasteProfile([
      coffee("me", "a", ["citrus"]),
      coffee("me", "b", ["nutty", "caramel", "creamy", "chocolate"]),
    ]);
    expect(profile[0]).toEqual({ id: "citrus", weight: 0.5 });
  });

  test("equal flavours follow the order of the flavour list", () => {
    expect(tasteProfile([coffee("me", "a", ["smoky", "berry", "chocolate"])]).map(({ id }) => id)).toEqual([
      "chocolate",
      "berry",
      "smoky",
    ]);
  });
});

describe("tasteMatch", () => {
  test("is unknown until both people have three coffees", () => {
    const mine = habit("me", ["nutty"]);
    const theirs = habit("priya", ["nutty"]);
    expect(tasteMatch([], [], NO_KEYS)).toEqual({
      band: "unknown",
      percent: null,
      shared: [],
      agreedCafes: [],
      disagreedCafes: [],
    });
    expect(tasteMatch(mine, theirs.slice(0, 2), NO_KEYS).band).toBe("unknown");
    expect(tasteMatch(mine.slice(0, 2), theirs, NO_KEYS).band).toBe("unknown");
    expect(tasteMatch(mine, theirs, NO_KEYS).band).toBe("close");
  });

  test("the bands follow flavour when no cafés are shared", () => {
    const mine = habit("me", ["chocolate", "nutty"]);
    expect(tasteMatch(mine, habit("a", ["chocolate", "nutty"]), NO_KEYS).band).toBe("close");
    expect(tasteMatch(mine, habit("b", ["chocolate", "berry"]), NO_KEYS).band).toBe("some");
    expect(tasteMatch(mine, habit("c", ["floral", "citrus"]), NO_KEYS).band).toBe("different");
  });

  test("loving a flavour is not the same as putting up with it", () => {
    const fan = habit("me", ["smoky"]);
    const critic = habit("priya", ["smoky"]).map((entry) => ({ ...entry, verdict: "once" as const }));
    expect(tasteMatch(fan, critic, NO_KEYS)).toMatchObject({ band: "different", shared: [] });
  });

  test("shared flavours are ones both people have gone back for twice", () => {
    const mine = [...habit("me", ["chocolate", "nutty"]), coffee("me", "x", ["berry"])];
    const theirs = [...habit("priya", ["nutty", "chocolate"]), coffee("priya", "y", ["berry"])];
    expect(tasteMatch(mine, theirs, NO_KEYS).shared).toEqual(["chocolate", "nutty"]);
  });

  test("a flavour that lets me down as often as not is not shared", () => {
    const mixed = (["back", "back", "once", "once"] as const).map((verdict) => coffee("me", "a", ["smoky"], verdict));
    expect(tasteMatch(mixed, habit("tom", ["smoky"]), NO_KEYS).shared).toEqual([]);
  });

  test("agreement uses each person's latest verdict, so a change of mind moves the café", () => {
    const keys = new Map([["a", "a"]]);
    const mine = [coffee("me", "a", ["nutty"], "back", 1), coffee("me", "a", ["nutty"], "back", 2)];
    const theirs = [coffee("priya", "a", ["nutty"], "back", 3)];
    expect(tasteMatch(mine, theirs, keys)).toMatchObject({ agreedCafes: ["a"], disagreedCafes: [] });
    const turned = [...mine, coffee("me", "a", ["nutty"], "once", 4)];
    expect(tasteMatch(turned, theirs, keys)).toMatchObject({ agreedCafes: [], disagreedCafes: ["a"] });
  });

  test("agreement joins duplicate rows and counts the café once", () => {
    const keys = new Map([
      ["mine", "osm:N1"],
      ["theirs", "osm:N1"],
    ]);
    const mine = [coffee("me", "mine", ["nutty"]), coffee("me", "mine", ["nutty"])];
    expect(tasteMatch(mine, [coffee("priya", "theirs", ["nutty"])], keys).agreedCafes).toEqual(["osm:N1"]);
  });

  test("agreement matters more as shared cafés add up", () => {
    // Same flavours throughout, but opposite verdicts at every café they share.
    const bands = [0, 1, 2, 4, 8].map((count) => {
      const at = (userId: string, verdict: Verdict) =>
        Array.from({ length: count }, (_, n) => [
          coffee(userId, `shared-${n}`, ["nutty"], verdict, 9),
          coffee(userId, `shared-${n}`, ["nutty"], "back", 1),
          coffee(userId, `shared-${n}`, ["nutty"], "back", 1),
        ]).flat();
      return tasteMatch(
        [...habit("me", ["nutty"]), ...at("me", "back")],
        [...habit("priya", ["nutty"]), ...at("priya", "once")],
        NO_KEYS,
      ).band;
    });
    expect(bands).toEqual(["close", "close", "close", "some", "different"]);
  });
});

describe("peopleByCloseness", () => {
  test("nobody followed, no list", () => {
    expect(peopleByCloseness(snapshot([], [], []))).toEqual([]);
  });

  test("a single person with no coffees is unknown", () => {
    expect(peopleByCloseness(snapshot([priya], [], []))).toEqual([
      { person: priya, match: { band: "unknown", percent: null, shared: [], agreedCafes: [], disagreedCafes: [] } },
    ]);
  });

  test("closest first, then people we cannot place yet", () => {
    const isla = profile("isla", "Isla");
    const coffees = [
      ...habit("me", ["nutty"]),
      ...habit("tom", ["smoky"]),
      ...habit("priya", ["nutty"]),
      coffee("isla", "isla-own-1", ["nutty"]),
    ];
    const ranked = peopleByCloseness(snapshot([isla, tom, priya], habitCafes("me", "tom", "priya", "isla"), coffees));
    expect(ranked.map(({ person, match }) => [person.name, match.band])).toEqual([
      ["Priya", "close"],
      ["Tom", "different"],
      ["Isla", "unknown"],
    ]);
  });

  test("ties go by name, then id", () => {
    const twins = [profile("2", "Sam"), profile("1", "Sam"), profile("3", "Ana")];
    expect(peopleByCloseness(snapshot(twins, [], [])).map(({ person }) => person.id)).toEqual(["3", "1", "2"]);
  });
});

describe("suggestions", () => {
  const mine = habit("me", ["chocolate", "nutty"]);
  const close = habit("priya", ["chocolate", "nutty"]);
  const far = habit("tom", ["floral", "citrus"]);
  const homes = habitCafes("me", "priya", "tom");
  const keysOf = (state: Snapshot) => suggestions(state).map(({ group }) => group.key);
  const only = (state: Snapshot, ...keys: string[]) => keysOf(state).filter((key) => keys.includes(key));

  test("nothing to go on, nothing suggested", () => {
    expect(suggestions(snapshot([], [], []))).toEqual([]);
    expect(suggestions(snapshot([priya], [cafe("empty")], []))).toEqual([]);
  });

  test("a new person still gets their friends' favourites", () => {
    const [first] = suggestions(snapshot([priya], [cafe("a")], [coffee("priya", "a", ["nutty"])]));
    expect(first).toMatchObject({ group: { key: "a" }, advocates: [priya], reasonFlavours: [] });
  });

  test("a café I have been to under a duplicate row is not new to me", () => {
    const cafes = [...homes, cafe("mine", "osm:N1"), cafe("theirs", "osm:N1")];
    const theirs = coffee("priya", "theirs", ["nutty"]);
    expect(only(snapshot([priya], cafes, [...mine, ...close, theirs]), "osm:N1")).toEqual(["osm:N1"]);
    const visited = [...mine, ...close, theirs, coffee("me", "mine", ["nutty"], "once")];
    expect(only(snapshot([priya], cafes, visited), "osm:N1")).toEqual([]);
  });

  test("a close match's favourite comes before one from someone with different taste", () => {
    const coffees = [...mine, ...close, ...far, coffee("tom", "a", ["nutty"]), coffee("priya", "b", ["nutty"])];
    expect(only(snapshot([tom, priya], [...homes, cafe("a"), cafe("b")], coffees), "a", "b")).toEqual(["b", "a"]);
  });

  test("once was enough from a close match outweighs a fan with different taste, but not the reverse", () => {
    const verdicts = (priyaGoes: boolean) => [
      ...mine,
      ...close,
      ...far,
      coffee("priya", "a", ["nutty"], priyaGoes ? "back" : "once"),
      coffee("tom", "a", ["nutty"], priyaGoes ? "once" : "back"),
    ];
    const cafes = [...homes, cafe("a")];
    expect(only(snapshot([priya, tom], cafes, verdicts(false)), "a")).toEqual([]);
    expect(only(snapshot([priya, tom], cafes, verdicts(true)), "a")).toEqual(["a"]);
  });

  test("a friend who changed their mind stops being an advocate", () => {
    const loved = coffee("priya", "a", ["nutty"], "back", 1);
    const left = coffee("priya", "a", ["nutty"], "once", 2);
    const cafes = [...homes, cafe("a")];
    expect(only(snapshot([priya], cafes, [...mine, ...close, loved]), "a")).toEqual(["a"]);
    expect(only(snapshot([priya], cafes, [...mine, ...close, left, loved]), "a")).toEqual([]);
  });

  test("advocates are closest first, and reasons are flavours found there that I go for", () => {
    const coffees = [
      ...mine,
      ...close,
      ...far,
      coffee("tom", "a", ["citrus", "nutty"]),
      coffee("priya", "a", ["chocolate", "spicy"]),
    ];
    const found = suggestions(snapshot([tom, priya], [...homes, cafe("a")], coffees));
    expect(found[0]).toMatchObject({
      group: { key: "a" },
      advocates: [priya, tom],
      reasonFlavours: ["chocolate", "nutty"],
    });
  });

  test("it was all right neither recommends a café nor argues against one", () => {
    const cafes = [...homes, cafe("a")];
    const fine = coffee("priya", "a", ["nutty"], "fine");
    expect(only(snapshot([priya], cafes, [...mine, ...close, fine]), "a")).toEqual([]);
    const withFan = [...mine, ...close, ...far, fine, coffee("tom", "a", ["nutty"])];
    const found = suggestions(snapshot([priya, tom], cafes, withFan)).find(({ group }) => group.key === "a");
    expect(found?.advocates).toEqual([tom]);
  });

  test("predicts a score from people with scores, and is null without any", () => {
    const cafes = [...homes, cafe("a"), cafe("b")];
    const coffees = [...mine, ...close, coffee("priya", "a", ["nutty"]), coffee("priya", "b", ["nutty"])];
    const list = ["a", "priya-own-1", "priya-own-2", "priya-own-3", "b"];
    const ranked = (ids: string[]) =>
      ids.map((cafeId, position): Ranking => ({ userId: "priya", cafeId, verdict: "back", position }));
    const predictedAt = (ids: string[]) =>
      suggestions(snapshot([priya], cafes, coffees, ranked(ids))).find(({ group }) => group.key === "a")?.predicted;
    expect(predictedAt(list)).toEqual({ score: 9.7, people: 1 });
    expect(predictedAt(list.slice(0, 4))).toBeNull();
  });
});

describe("the middle verdict", () => {
  test("sits between the others in a palate", () => {
    const weights = tasteProfile([
      coffee("me", "a", ["citrus"], "once"),
      coffee("me", "b", ["nutty"], "back"),
      coffee("me", "c", ["berry"], "fine"),
    ]);
    expect(weights.map(({ id }) => id)).toEqual(["nutty", "berry", "citrus"]);
  });

  test("sits between the others as evidence about a flavour", () => {
    const fan = [...habit("me", ["smoky"]), ...habit("me", ["nutty"])];
    const percentFor = (verdict: Verdict) => {
      const theirs = [...habit("tom", ["nutty"]), ...habit("tom", ["smoky"]).map((entry) => ({ ...entry, verdict }))];
      return tasteMatch(fan, theirs, NO_KEYS).percent ?? -1;
    };
    expect(percentFor("back")).toBeGreaterThan(percentFor("fine"));
    expect(percentFor("fine")).toBeGreaterThan(percentFor("once"));
  });

  test("one step apart is half an agreement, and neither agreed nor disagreed", () => {
    const at = (userId: string, verdict: Verdict) =>
      ["a", "b", "c", "d"].map((id) => coffee(userId, id, ["nutty"], verdict, 9));
    const percents = (["back", "fine", "once"] as const).map((verdict) => {
      const match = tasteMatch(
        [...habit("me", ["nutty"]), ...at("me", "back")],
        [...habit("tom", ["nutty"]), ...at("tom", verdict)],
        NO_KEYS,
      );
      expect(match.agreedCafes).toHaveLength(verdict === "back" ? 4 : 0);
      expect(match.disagreedCafes).toHaveLength(verdict === "once" ? 4 : 0);
      return match.percent;
    });
    // Same flavour throughout, and four shared cafés weigh a half: 1/2 + 1/2 of 1, 1/2 and 0.
    expect(percents).toEqual([100, 75, 50]);
  });
});

describe("weeklyStreak", () => {
  const at = (...times: string[]) => times.map((hadAt) => ({ ...coffee("me", "a", ["nutty"]), hadAt }));
  const london = (now: string, ...times: string[]) => weeklyStreak(at(...times), new Date(now), "Europe/London");

  test("no coffees, no streak", () => {
    expect(london("2026-12-30T12:00:00Z")).toBe(0);
  });

  test("counts weeks, not coffees, from Monday to Sunday", () => {
    // Monday 14, Sunday 20 and Monday 21 December.
    expect(london("2026-12-23T12:00:00Z", "2026-12-14T00:00:00Z", "2026-12-20T23:59:59Z")).toBe(1);
    expect(london("2026-12-23T12:00:00Z", "2026-12-20T23:59:59Z", "2026-12-21T00:00:00Z")).toBe(2);
  });

  test("a week still running does not break it, and a whole week without one does", () => {
    const lastWeek = ["2026-12-15T09:00:00Z", "2026-12-08T09:00:00Z"];
    expect(london("2026-12-21T00:00:00Z", ...lastWeek)).toBe(2);
    expect(london("2026-12-27T23:59:59Z", ...lastWeek)).toBe(2);
    expect(london("2026-12-28T00:00:00Z", ...lastWeek)).toBe(0);
  });

  test("stops at the first gap", () => {
    expect(london("2026-12-30T12:00:00Z", "2026-12-29T09:00:00Z", "2026-12-22T09:00:00Z", "2026-12-08T09:00:00Z")).toBe(
      2,
    );
  });

  test("runs through the end of the year, including one with 53 weeks", () => {
    // The week of Monday 28 December 2026 is week 53 and ends on Sunday 3 January.
    const visits = ["2026-12-23T09:00:00Z", "2027-01-03T09:00:00Z", "2027-01-04T09:00:00Z"];
    expect(london("2027-01-06T12:00:00Z", ...visits)).toBe(3);
  });

  test("uses the calendar where the person is", () => {
    const sundayNightInLondon = "2026-12-20T23:30:00Z";
    const now = new Date("2026-12-21T12:00:00Z");
    const visits = at(sundayNightInLondon, "2026-12-21T10:00:00Z");
    expect(weeklyStreak(visits, now, "Europe/London")).toBe(2);
    expect(weeklyStreak(visits, now, "Asia/Tokyo")).toBe(1);
  });

  test("the hour that clocks skip or repeat does not move a coffee to another week", () => {
    // Clocks go forward on Sunday 29 March and back on Sunday 25 October 2026.
    expect(london("2026-03-30T12:00:00Z", "2026-03-29T22:59:59Z", "2026-03-29T23:00:00Z")).toBe(2);
    expect(london("2026-10-26T12:00:00Z", "2026-10-25T23:59:59Z", "2026-10-26T00:00:00Z")).toBe(2);
  });

  test("works from the midnight dates on a public page", () => {
    const visits = at("2026-12-21T00:00:00.000Z", "2026-12-14T00:00:00.000Z");
    expect(weeklyStreak(visits, new Date("2026-12-23T12:00:00Z"), "UTC")).toBe(2);
  });
});
