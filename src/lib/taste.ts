import { FLAVOURS, type FlavourId } from "./flavours";
import { averageScore, scoresFor } from "./scores";
import type {
  Band,
  Cafe,
  CafeGroup,
  Coffee,
  FlavourWeight,
  PersonMatch,
  Profile,
  ScoreFrom,
  Snapshot,
  Suggestion,
  TasteMatch,
  Verdict,
} from "./types";

/** Three coffees is a habit rather than a visit, so it is also when two people can be compared. */
const REGULAR_COFFEES = 3;
const COMPARABLE_COFFEES = 3;

/** A flavour in a coffee you would not repeat still says a little about what you order. */
const PALATE: Record<Verdict, number> = { back: 4, fine: 2, once: 1 };

/**
 * A poor coffee is weaker evidence against its flavours than a good one is for them: the milk may just have been burnt.
 * "It was fine" is halfway between the two, which leaves it slightly in favour.
 */
const LEANING: Record<Verdict, number> = { back: 4, fine: 1, once: -2 };

/** Used when someone's likes and dislikes cancel out, which is no evidence either way. */
const NEUTRAL_SIMILARITY = 0.5;

/** Once is an accident, twice is a choice. */
const GO_FOR_COFFEES = 2;
/** Just above an even spread over all 12 flavours (0.083), so it has to stand out in what they drink. */
const GO_FOR_SHARE = 0.1;

/** The second shared café counts for a quarter, four for half and seven for two thirds. The first counts for nothing. */
const AGREEMENT_HALFWAY = 3;

/** In percent, like every closeness here. Most of what two people like, and most of their verdicts, line up. */
const CLOSE_FROM = 70;
/** Below this they differ more often than not. */
const SOME_FROM = 40;

/** An unproven person's word is worth as much as that of someone who only just shares some of my taste. */
const UNKNOWN_TRUST = SOME_FROM;
/** Someone with opposite taste is still someone I follow who has been there. */
const LEAST_TRUST = 10;
/** "It was fine" is no reason to go and no reason to stay away. */
const SUPPORT: Record<Verdict, number> = { back: 1, fine: 0, once: -1 };

const DAY = 86_400_000;

/** Divides evenly by 1, 2, 3 and 4 flavours, which keeps sums whole and so independent of input order. */
const COFFEE_SHARES = 12;

const FLAVOUR_ORDER = new Map<FlavourId, number>(FLAVOURS.map((flavour, index) => [flavour.id, index]));

// Plain code unit order. localeCompare would give different answers on different devices.
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareFlavours(a: FlavourId, b: FlavourId): number {
  return (FLAVOUR_ORDER.get(a) ?? 0) - (FLAVOUR_ORDER.get(b) ?? 0);
}

function compareProfiles(a: Profile, b: Profile): number {
  return compareText(a.name, b.name) || compareText(a.id, b.id);
}

/** Sort order for coffees. Two with the same timestamp are settled by id. */
export function newestFirst(a: Pick<Coffee, "id" | "hadAt">, b: Pick<Coffee, "id" | "hadAt">): number {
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
    .filter((visit) => visit.coffees.length >= REGULAR_COFFEES && latestOf(visit.coffees)?.verdict === "back")
    .toSorted((a, b) => b.coffees.length - a.coffees.length || compareProfiles(a.person, b.person))
    .map((visit) => visit.person);
}

/** Most recently visited first. Cafés nobody has logged yet come last. */
export function groupCafes(snapshot: Snapshot): CafeGroup[] {
  const keyOf = keysByCafeId(snapshot.cafes);
  const coffeesByKey = groupBy(snapshot.coffees, (coffee) => keyOf.get(coffee.cafeId) ?? coffee.cafeId);
  const people = [snapshot.me, ...snapshot.following];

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
function flavourTotals(coffees: readonly Coffee[], weights: Record<Verdict, number>): Map<FlavourId, number> {
  const totals = new Map<FlavourId, number>();
  for (const coffee of coffees) {
    const share = (weights[coffee.verdict] * COFFEE_SHARES) / coffee.flavours.length;
    for (const flavour of coffee.flavours) totals.set(flavour, (totals.get(flavour) ?? 0) + share);
  }
  return totals;
}

export function tasteProfile(coffees: readonly Coffee[]): FlavourWeight[] {
  const totals = [...flavourTotals(coffees, PALATE)];
  const sum = totals.reduce((running, [, total]) => running + total, 0);
  return totals
    .toSorted(([idA, a], [idB, b]) => b - a || compareFlavours(idA, idB))
    .map(([id, total]) => ({ id, weight: total / sum }));
}

/** The flavours someone really goes for, with how much they matter to them. */
function goesFor(coffees: readonly Coffee[]): Map<FlavourId, number> {
  const verdicts = new Map<FlavourId, Record<Verdict, number>>();
  for (const coffee of coffees) {
    for (const flavour of coffee.flavours) {
      const seen = verdicts.get(flavour) ?? { back: 0, fine: 0, once: 0 };
      seen[coffee.verdict] += 1;
      verdicts.set(flavour, seen);
    }
  }
  const favourites = new Map<FlavourId, number>();
  for (const { id, weight } of tasteProfile(coffees)) {
    const seen = verdicts.get(id);
    if (seen && seen.back >= GO_FOR_COFFEES && seen.back > seen.once && weight >= GO_FOR_SHARE) {
      favourites.set(id, weight);
    }
  }
  return favourites;
}

/** Cosine between two people's likes and dislikes, from 0 (nothing in common, or opposed) to 1. */
function flavourSimilarity(mine: readonly Coffee[], theirs: readonly Coffee[]): number {
  const a = flavourTotals(mine, LEANING);
  const b = flavourTotals(theirs, LEANING);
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

function latestVerdicts(coffees: readonly Coffee[], keyOf: ReadonlyMap<string, string>): Map<string, Verdict> {
  const verdicts = new Map<string, Verdict>();
  for (const coffee of coffees.toSorted(newestFirst)) {
    const key = keyOf.get(coffee.cafeId) ?? coffee.cafeId;
    if (!verdicts.has(key)) verdicts.set(key, coffee.verdict);
  }
  return verdicts;
}

function bandFor(percent: number): Band {
  if (percent >= CLOSE_FROM) return "close";
  return percent >= SOME_FROM ? "some" : "different";
}

/**
 * Two verdicts one step apart, such as "I'd go back" and "It was fine", count as half an agreement and are listed
 * neither as agreed nor as disagreed: nobody would call that a disagreement.
 */
export function tasteMatch(
  mine: readonly Coffee[],
  theirs: readonly Coffee[],
  keyOf: ReadonlyMap<string, string>,
): TasteMatch {
  const theirVerdicts = latestVerdicts(theirs, keyOf);
  const agreedCafes: string[] = [];
  const disagreedCafes: string[] = [];
  let sharedCafes = 0;
  for (const [key, verdict] of latestVerdicts(mine, keyOf)) {
    const theirVerdict = theirVerdicts.get(key);
    if (theirVerdict === undefined) continue;
    sharedCafes += 1;
    if (theirVerdict === verdict) agreedCafes.push(key);
    else if (theirVerdict !== "fine" && verdict !== "fine") disagreedCafes.push(key);
  }

  const theirFavourites = goesFor(theirs);
  const shared = [...goesFor(mine)]
    .flatMap(([id, weight]) => {
      const theirWeight = theirFavourites.get(id);
      return theirWeight === undefined ? [] : [{ id, strength: Math.min(weight, theirWeight) }];
    })
    .toSorted((a, b) => b.strength - a.strength || compareFlavours(a.id, b.id))
    .map(({ id }) => id);

  let percent: number | null = null;
  if (mine.length >= COMPARABLE_COFFEES && theirs.length >= COMPARABLE_COFFEES) {
    let score = flavourSimilarity(mine, theirs);
    if (sharedCafes > 1) {
      const agreementWeight = (sharedCafes - 1) / (sharedCafes - 1 + AGREEMENT_HALFWAY);
      const oneStepApart = sharedCafes - agreedCafes.length - disagreedCafes.length;
      const agreement = (agreedCafes.length + oneStepApart / 2) / sharedCafes;
      score = (1 - agreementWeight) * score + agreementWeight * agreement;
    }
    percent = Math.round(score * 100);
  }

  return {
    // From the rounded percentage, so the word and the number on screen always agree.
    band: percent === null ? "unknown" : bandFor(percent),
    percent,
    shared,
    agreedCafes: agreedCafes.toSorted(compareText),
    disagreedCafes: disagreedCafes.toSorted(compareText),
  };
}

/** People I follow, closest first. Those who cannot be compared yet come last. */
export function peopleByCloseness(snapshot: Snapshot): PersonMatch[] {
  const keyOf = keysByCafeId(snapshot.cafes);
  const byPerson = groupBy(snapshot.coffees, (coffee) => coffee.userId);
  const mine = byPerson.get(snapshot.me.id) ?? [];
  return snapshot.following
    .map((person) => ({ person, match: tasteMatch(mine, byPerson.get(person.id) ?? [], keyOf) }))
    .toSorted((a, b) => (b.match.percent ?? -1) - (a.match.percent ?? -1) || compareProfiles(a.person, b.person));
}

/** Person id, then café key, to score. People whose scores are still hidden are left out. */
export function scoresByPerson(snapshot: Snapshot): ReadonlyMap<string, ReadonlyMap<string, number>> {
  const keyOf = keysByCafeId(snapshot.cafes);
  return new Map(
    [snapshot.me, ...snapshot.following].flatMap((person) => {
      const scores = scoresFor(snapshot.rankings, person.id);
      return scores ? [[person.id, new Map([...scores].map(([id, score]) => [keyOf.get(id) ?? id, score]))]] : [];
    }),
  );
}

/** What I might score a café, from people I can be compared with. The closer our taste, the more they count. */
export function predictScore(
  matches: readonly PersonMatch[],
  scores: ReadonlyMap<string, ReadonlyMap<string, number>>,
  key: string,
): ScoreFrom | null {
  return averageScore(
    matches.flatMap(({ person, match }) => {
      const score = scores.get(person.id)?.get(key);
      if (score === undefined || match.percent === null) return [];
      return [{ score, weight: Math.max(match.percent, LEAST_TRUST) }];
    }),
  );
}

/** Cafés I have not been to where the people who would go back outweigh those for whom once was enough. */
export function suggestions(snapshot: Snapshot): Suggestion[] {
  const matches = peopleByCloseness(snapshot);
  const scores = scoresByPerson(snapshot);
  const myFavourites = goesFor(snapshot.coffees.filter((coffee) => coffee.userId === snapshot.me.id));

  const found: { suggestion: Suggestion; support: number }[] = [];
  for (const group of groupCafes(snapshot)) {
    const byPerson = groupBy(group.coffees, (coffee) => coffee.userId);
    if (byPerson.has(snapshot.me.id)) continue;

    let support = 0;
    const advocates: Profile[] = [];
    const flavoursHere = new Set<FlavourId>();
    for (const { person, match } of matches) {
      const theirs = byPerson.get(person.id) ?? [];
      const verdict = latestOf(theirs)?.verdict;
      if (!verdict) continue;
      support += SUPPORT[verdict] * Math.max(match.percent ?? UNKNOWN_TRUST, LEAST_TRUST);
      if (verdict !== "back") continue;
      advocates.push(person);
      for (const coffee of theirs) {
        if (coffee.verdict === "back") for (const flavour of coffee.flavours) flavoursHere.add(flavour);
      }
    }
    if (advocates.length === 0 || support <= 0) continue;

    const reasonFlavours = [...myFavourites.keys()].filter((flavour) => flavoursHere.has(flavour));
    const predicted = predictScore(matches, scores, group.key);
    found.push({ suggestion: { group, advocates, reasonFlavours, predicted }, support });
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

/**
 * Weeks in a row with a coffee, Monday to Sunday by the calendar in timeZone. Pass one person's coffees.
 * A week still running counts once it has a coffee, and until then does not break the streak.
 */
export function weeklyStreak(coffees: readonly Coffee[], now: Date, timeZone: string): number {
  const calendar = new Intl.DateTimeFormat("en-u-ca-gregory-nu-latn", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  // Counts calendar days rather than hours, so a 23 or 25 hour day cannot move a coffee to another week.
  const weekOf = (at: Date): number => {
    const parts = new Map(calendar.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    const day = Date.UTC(parts.get("year") ?? 0, (parts.get("month") ?? 1) - 1, parts.get("day") ?? 1) / DAY;
    // 1 January 1970 was a Thursday, three days into its week.
    return Math.floor((day + 3) / 7);
  };

  const weeks = new Set(coffees.map((coffee) => weekOf(new Date(coffee.hadAt))));
  const thisWeek = weekOf(now);
  const newest = weeks.has(thisWeek) ? thisWeek : thisWeek - 1;
  let streak = 0;
  while (weeks.has(newest - streak)) streak += 1;
  return streak;
}
