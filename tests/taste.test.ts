import { describe, expect, test } from "vitest";
import type { FlavourId } from "@/lib/flavours";
import { cafeKey, friendsByCloseness, groupCafes, suggestions, tasteMatch, tasteProfile } from "@/lib/taste";
import type { Cafe, Coffee, Profile, Snapshot } from "@/lib/types";

const me: Profile = { id: "me", name: "Jess" };
const priya: Profile = { id: "priya", name: "Priya" };
const tom: Profile = { id: "tom", name: "Tom" };
const NO_KEYS: ReadonlyMap<string, string> = new Map();

let made = 0;
function coffee(
  userId: string,
  cafeId: string,
  flavours: FlavourId[],
  goBack = true,
  day = 1,
  id = `coffee-${(made += 1)}`,
): Coffee {
  const hadAt = `2026-03-${String(day).padStart(2, "0")}T09:00:00.000Z`;
  return { id, userId, cafeId, drink: "Filter", flavours, goBack, note: "", photoUrl: null, hadAt };
}

function cafe(id: string, placeRef: string | null = null): Cafe {
  return { id, placeRef, name: id, address: null, lat: 51.45, lng: -2.59 };
}

function snapshot(friends: Profile[], cafes: Cafe[], coffees: Coffee[]): Snapshot {
  return { me, friends, cafes, coffees };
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
    const older = coffee("me", "row-b", ["nutty"], true, 1);
    const newer = coffee("priya", "row-a", ["nutty"], true, 2);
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
    const visits = [1, 2, 3, 4].map((day) => coffee("me", "a", ["nutty"], true, day));
    const turned = coffee("me", "a", ["nutty"], false, 5);
    expect(groupCafes(snapshot([], [cafe("a")], visits))[0]?.regulars).toEqual([me]);
    expect(groupCafes(snapshot([], [cafe("a")], [turned, ...visits]))[0]?.regulars).toEqual([]);
  });

  test("coffees with the same timestamp are ordered by id", () => {
    const first = coffee("me", "a", ["nutty"], true, 1, "1");
    const second = coffee("me", "a", ["nutty"], false, 1, "2");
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
    const profile = tasteProfile([coffee("me", "a", ["citrus"], false), coffee("me", "b", ["nutty"], true)]);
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
    expect(tasteMatch([], [], NO_KEYS)).toEqual({ band: "unknown", shared: [], agreedCafes: [], disagreedCafes: [] });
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
    const critic = habit("priya", ["smoky"]).map((entry) => ({ ...entry, goBack: false }));
    expect(tasteMatch(fan, critic, NO_KEYS)).toMatchObject({ band: "different", shared: [] });
  });

  test("shared flavours are ones both people have gone back for twice", () => {
    const mine = [...habit("me", ["chocolate", "nutty"]), coffee("me", "x", ["berry"])];
    const theirs = [...habit("priya", ["nutty", "chocolate"]), coffee("priya", "y", ["berry"])];
    expect(tasteMatch(mine, theirs, NO_KEYS).shared).toEqual(["chocolate", "nutty"]);
  });

  test("a flavour that lets me down as often as not is not shared", () => {
    const mixed = [true, true, false, false].map((goBack) => coffee("me", "a", ["smoky"], goBack));
    expect(tasteMatch(mixed, habit("tom", ["smoky"]), NO_KEYS).shared).toEqual([]);
  });

  test("agreement uses each person's latest verdict, so a change of mind moves the café", () => {
    const keys = new Map([["a", "a"]]);
    const mine = [coffee("me", "a", ["nutty"], true, 1), coffee("me", "a", ["nutty"], true, 2)];
    const theirs = [coffee("priya", "a", ["nutty"], true, 3)];
    expect(tasteMatch(mine, theirs, keys)).toMatchObject({ agreedCafes: ["a"], disagreedCafes: [] });
    const turned = [...mine, coffee("me", "a", ["nutty"], false, 4)];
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
      const at = (userId: string, goBack: boolean) =>
        Array.from({ length: count }, (_, n) => [
          coffee(userId, `shared-${n}`, ["nutty"], goBack, 9),
          coffee(userId, `shared-${n}`, ["nutty"], true, 1),
          coffee(userId, `shared-${n}`, ["nutty"], true, 1),
        ]).flat();
      return tasteMatch(
        [...habit("me", ["nutty"]), ...at("me", true)],
        [...habit("priya", ["nutty"]), ...at("priya", false)],
        NO_KEYS,
      ).band;
    });
    expect(bands).toEqual(["close", "close", "close", "some", "different"]);
  });
});

describe("friendsByCloseness", () => {
  test("no friends, no list", () => {
    expect(friendsByCloseness(snapshot([], [], []))).toEqual([]);
  });

  test("a single friend with no coffees is unknown", () => {
    expect(friendsByCloseness(snapshot([priya], [], []))).toEqual([
      { friend: priya, match: { band: "unknown", shared: [], agreedCafes: [], disagreedCafes: [] } },
    ]);
  });

  test("closest first, then people we cannot place yet, and no score leaks out", () => {
    const isla: Profile = { id: "isla", name: "Isla" };
    const coffees = [
      ...habit("me", ["nutty"]),
      ...habit("tom", ["smoky"]),
      ...habit("priya", ["nutty"]),
      coffee("isla", "isla-own-1", ["nutty"]),
    ];
    const ranked = friendsByCloseness(snapshot([isla, tom, priya], habitCafes("me", "tom", "priya", "isla"), coffees));
    expect(ranked.map(({ friend, match }) => [friend.name, match.band])).toEqual([
      ["Priya", "close"],
      ["Tom", "different"],
      ["Isla", "unknown"],
    ]);
    for (const entry of ranked) {
      expect(Object.keys(entry).toSorted()).toEqual(["friend", "match"]);
      expect(Object.keys(entry.match).toSorted()).toEqual(["agreedCafes", "band", "disagreedCafes", "shared"]);
    }
  });

  test("ties go by name, then id", () => {
    const twins = [
      { id: "2", name: "Sam" },
      { id: "1", name: "Sam" },
      { id: "3", name: "Ana" },
    ];
    expect(friendsByCloseness(snapshot(twins, [], [])).map(({ friend }) => friend.id)).toEqual(["3", "1", "2"]);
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
    const visited = [...mine, ...close, theirs, coffee("me", "mine", ["nutty"], false)];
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
      coffee("priya", "a", ["nutty"], priyaGoes),
      coffee("tom", "a", ["nutty"], !priyaGoes),
    ];
    const cafes = [...homes, cafe("a")];
    expect(only(snapshot([priya, tom], cafes, verdicts(false)), "a")).toEqual([]);
    expect(only(snapshot([priya, tom], cafes, verdicts(true)), "a")).toEqual(["a"]);
  });

  test("a friend who changed their mind stops being an advocate", () => {
    const loved = coffee("priya", "a", ["nutty"], true, 1);
    const left = coffee("priya", "a", ["nutty"], false, 2);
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
});
