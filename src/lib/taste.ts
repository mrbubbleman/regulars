import { FLAVOURS, type FlavourId } from "./flavours";
import type {
  Band,
  Cafe,
  CafeGroup,
  Coffee,
  FlavourWeight,
  FriendMatch,
  Profile,
  Snapshot,
  Suggestion,
  TasteMatch,
} from "./types";

/** Three coffees is a habit rather than a visit, so it is also when two people can be compared. */
const REGULAR_COFFEES = 3;
const COMPARABLE_COFFEES = 3;

/** A flavour in a coffee you would not repeat still says a little about what you order. */
const PALATE_GO_BACK = 4;
const PALATE_ONCE = 1;

/** A poor coffee is weaker evidence against its flavours than a good one is for them: the milk may just have been burnt. */
const LEANING_GO_BACK = 2;
const LEANING_ONCE = -1;

/** Used when someone's likes and dislikes cancel out, which is no evidence either way. */
const NEUTRAL_SIMILARITY = 0.5;

/** Once is an accident, twice is a choice. */
const GO_FOR_COFFEES = 2;
/** Just above an even spread over all 12 flavours (0.083), so it has to stand out in what they drink. */
const GO_FOR_SHARE = 0.1;

/** The second shared café counts for a quarter, four for half and seven for two thirds. The first counts for nothing. */
const AGREEMENT_HALFWAY = 3;

/** Most of what two people like, and most of their verdicts, line up. */
const CLOSE_FROM = 0.7;
/** Below this they differ more often than not. */
const SOME_FROM = 0.4;

/** An unproven friend's word is worth as much as that of someone who only just shares some of my taste. */
const UNKNOWN_TRUST = SOME_FROM;
/** Someone with opposite taste is still a friend who has been there. */
const LEAST_TRUST = 0.1;

/** Divides evenly by 1, 2, 3 and 4 flavours, which keeps sums whole and so independent of input order. */
const COFFEE_SHARES = 12;

const FLAVOUR_ORDER = new Map<FlavourId, number>(FLAVOURS.map((flavour, index) => [flavour.id, index]));

interface RankedFriend extends FriendMatch {
  score: number | null;
}

// Plain code unit order. localeCompare would give different answers on different devices.
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareFlavours(a: FlavourId, b: FlavourId): number {
  return (FLAVOUR_ORDER.get(a) ?? 0) - (FLAVOUR_ORDER.get(b) ?? 0);
}

function compareProfiles(a: Profile, b: Profile): number {
  return compareText(a.name, b.name) || compareText(a.id, b.id);
}

/** Sort order for coffees. Two with the same timestamp are settled by id. */
export function newestFirst(a: Coffee, b: Coffee): number {
  return Date.parse(b.hadAt) - Date.parse(a.hadAt) || compareText(b.id, a.id);
}

export function cafeKey(cafe: Cafe): string {
  return cafe.placeRef ?? cafe.id;
}

function keysByCafeId(cafes: readonly Cafe[]): Map<string, string> {
  return new Map(cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

function latestOf(coffees: readonly Coffee[]): Coffee | undefined {
  return coffees.toSorted(newestFirst)[0];
}

function regularsOf(coffees: readonly Coffee[], people: readonly Profile[]): Profile[] {
  const byPerson = groupBy(coffees, (coffee) => coffee.userId);
  return people
    .map((person) => ({ person, coffees: byPerson.get(person.id) ?? [] }))
    .filter((visit) => visit.coffees.length >= REGULAR_COFFEES && latestOf(visit.coffees)?.goBack === true)
    .toSorted((a, b) => b.coffees.length - a.coffees.length || compareProfiles(a.person, b.person))
    .map((visit) => visit.person);
}

/** Most recently visited first. Cafés nobody has logged yet come last. */
export function groupCafes(snapshot: Snapshot): CafeGroup[] {
  const keyOf = keysByCafeId(snapshot.cafes);
  const coffeesByKey = groupBy(snapshot.coffees, (coffee) => keyOf.get(coffee.cafeId) ?? coffee.cafeId);
  const people = [snapshot.me, ...snapshot.friends];

  const groups: CafeGroup[] = [];
  for (const [key, rows] of groupBy(snapshot.cafes, cafeKey)) {
    // Any row would do, but it has to be the same one every time.
    const cafe = rows.toSorted((a, b) => compareText(a.id, b.id))[0];
    if (!cafe) continue;
    const coffees = (coffeesByKey.get(key) ?? []).toSorted(newestFirst);
    groups.push({ key, cafe, coffees, regulars: regularsOf(coffees, people) });
  }

  return groups.toSorted((a, b) => {
    const newestA = a.coffees[0];
    const newestB = b.coffees[0];
    if (newestA && newestB) return newestFirst(newestA, newestB);
    if (newestA) return -1;
    if (newestB) return 1;
    return compareText(a.key, b.key);
  });
}

/** Each coffee has the same say, shared between its flavours. */
function flavourTotals(coffees: readonly Coffee[], goBack: number, once: number): Map<FlavourId, number> {
  const totals = new Map<FlavourId, number>();
  for (const coffee of coffees) {
    const share = ((coffee.goBack ? goBack : once) * COFFEE_SHARES) / coffee.flavours.length;
    for (const flavour of coffee.flavours) totals.set(flavour, (totals.get(flavour) ?? 0) + share);
  }
  return totals;
}

export function tasteProfile(coffees: readonly Coffee[]): FlavourWeight[] {
  const totals = [...flavourTotals(coffees, PALATE_GO_BACK, PALATE_ONCE)];
  const sum = totals.reduce((running, [, total]) => running + total, 0);
  return totals
    .toSorted(([idA, a], [idB, b]) => b - a || compareFlavours(idA, idB))
    .map(([id, total]) => ({ id, weight: total / sum }));
}

/** The flavours someone really goes for, with how much they matter to them. */
function goesFor(coffees: readonly Coffee[]): Map<FlavourId, number> {
  const verdicts = new Map<FlavourId, { goBack: number; once: number }>();
  for (const coffee of coffees) {
    for (const flavour of coffee.flavours) {
      const seen = verdicts.get(flavour) ?? { goBack: 0, once: 0 };
      if (coffee.goBack) seen.goBack += 1;
      else seen.once += 1;
      verdicts.set(flavour, seen);
    }
  }
  const favourites = new Map<FlavourId, number>();
  for (const { id, weight } of tasteProfile(coffees)) {
    const seen = verdicts.get(id);
    if (seen && seen.goBack >= GO_FOR_COFFEES && seen.goBack > seen.once && weight >= GO_FOR_SHARE) {
      favourites.set(id, weight);
    }
  }
  return favourites;
}

/** Cosine between two people's likes and dislikes, from 0 (nothing in common, or opposed) to 1. */
function flavourSimilarity(mine: readonly Coffee[], theirs: readonly Coffee[]): number {
  const a = flavourTotals(mine, LEANING_GO_BACK, LEANING_ONCE);
  const b = flavourTotals(theirs, LEANING_GO_BACK, LEANING_ONCE);
  let dot = 0;
  let lengthA = 0;
  let lengthB = 0;
  for (const { id } of FLAVOURS) {
    const x = a.get(id) ?? 0;
    const y = b.get(id) ?? 0;
    dot += x * y;
    lengthA += x * x;
    lengthB += y * y;
  }
  if (lengthA === 0 || lengthB === 0) return NEUTRAL_SIMILARITY;
  return Math.max(0, dot / Math.sqrt(lengthA * lengthB));
}

function latestVerdicts(coffees: readonly Coffee[], keyOf: ReadonlyMap<string, string>): Map<string, boolean> {
  const verdicts = new Map<string, boolean>();
  for (const coffee of coffees.toSorted(newestFirst)) {
    const key = keyOf.get(coffee.cafeId) ?? coffee.cafeId;
    if (!verdicts.has(key)) verdicts.set(key, coffee.goBack);
  }
  return verdicts;
}

function bandFor(score: number): Band {
  if (score >= CLOSE_FROM) return "close";
  return score >= SOME_FROM ? "some" : "different";
}

function compare(
  mine: readonly Coffee[],
  theirs: readonly Coffee[],
  keyOf: ReadonlyMap<string, string>,
): { match: TasteMatch; score: number | null } {
  const theirVerdicts = latestVerdicts(theirs, keyOf);
  const agreedCafes: string[] = [];
  const disagreedCafes: string[] = [];
  for (const [key, goBack] of latestVerdicts(mine, keyOf)) {
    const theirVerdict = theirVerdicts.get(key);
    if (theirVerdict === undefined) continue;
    (theirVerdict === goBack ? agreedCafes : disagreedCafes).push(key);
  }

  const theirFavourites = goesFor(theirs);
  const shared = [...goesFor(mine)]
    .flatMap(([id, weight]) => {
      const theirWeight = theirFavourites.get(id);
      return theirWeight === undefined ? [] : [{ id, strength: Math.min(weight, theirWeight) }];
    })
    .toSorted((a, b) => b.strength - a.strength || compareFlavours(a.id, b.id))
    .map(({ id }) => id);

  let score: number | null = null;
  if (mine.length >= COMPARABLE_COFFEES && theirs.length >= COMPARABLE_COFFEES) {
    score = flavourSimilarity(mine, theirs);
    const sharedCafes = agreedCafes.length + disagreedCafes.length;
    if (sharedCafes > 1) {
      const agreementWeight = (sharedCafes - 1) / (sharedCafes - 1 + AGREEMENT_HALFWAY);
      score = (1 - agreementWeight) * score + agreementWeight * (agreedCafes.length / sharedCafes);
    }
  }

  return {
    match: {
      band: score === null ? "unknown" : bandFor(score),
      shared,
      agreedCafes: agreedCafes.toSorted(compareText),
      disagreedCafes: disagreedCafes.toSorted(compareText),
    },
    score,
  };
}

export function tasteMatch(
  mine: readonly Coffee[],
  theirs: readonly Coffee[],
  keyOf: ReadonlyMap<string, string>,
): TasteMatch {
  return compare(mine, theirs, keyOf).match;
}

function rankFriends(snapshot: Snapshot): RankedFriend[] {
  const keyOf = keysByCafeId(snapshot.cafes);
  const byPerson = groupBy(snapshot.coffees, (coffee) => coffee.userId);
  const mine = byPerson.get(snapshot.me.id) ?? [];
  return snapshot.friends
    .map((friend) => ({ friend, ...compare(mine, byPerson.get(friend.id) ?? [], keyOf) }))
    .toSorted((a, b) => (b.score ?? -1) - (a.score ?? -1) || compareProfiles(a.friend, b.friend));
}

/** Closest first. Friends who cannot be compared yet come last. */
export function friendsByCloseness(snapshot: Snapshot): FriendMatch[] {
  return rankFriends(snapshot).map(({ friend, match }) => ({ friend, match }));
}

/** Cafés I have not been to where the friends who would go back outweigh those who would not. */
export function suggestions(snapshot: Snapshot): Suggestion[] {
  const ranked = rankFriends(snapshot);
  const myFavourites = goesFor(snapshot.coffees.filter((coffee) => coffee.userId === snapshot.me.id));

  const found: { suggestion: Suggestion; support: number }[] = [];
  for (const group of groupCafes(snapshot)) {
    const byPerson = groupBy(group.coffees, (coffee) => coffee.userId);
    if (byPerson.has(snapshot.me.id)) continue;

    let support = 0;
    const advocates: Profile[] = [];
    const flavoursHere = new Set<FlavourId>();
    for (const { friend, score } of ranked) {
      const theirs = byPerson.get(friend.id);
      if (!theirs) continue;
      const trust = score === null ? UNKNOWN_TRUST : Math.max(score, LEAST_TRUST);
      if (latestOf(theirs)?.goBack !== true) {
        support -= trust;
        continue;
      }
      support += trust;
      advocates.push(friend);
      for (const coffee of theirs) {
        if (coffee.goBack) for (const flavour of coffee.flavours) flavoursHere.add(flavour);
      }
    }
    if (advocates.length === 0 || support <= 0) continue;

    const reasonFlavours = [...myFavourites.keys()].filter((flavour) => flavoursHere.has(flavour));
    found.push({ suggestion: { group, advocates, reasonFlavours }, support });
  }

  return found
    .toSorted(
      (a, b) =>
        b.support - a.support ||
        b.suggestion.reasonFlavours.length - a.suggestion.reasonFlavours.length ||
        compareText(a.suggestion.group.key, b.suggestion.group.key),
    )
    .map(({ suggestion }) => suggestion);
}
