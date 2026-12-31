import { FLAVOURS, type FlavourId } from "@/lib/flavours";
import { cafeScores } from "@/lib/ranking";
import { suggestions, tasteProfile } from "@/lib/taste";
import {
  DRINKS,
  VERDICTS,
  type Cafe,
  type CafeGroup,
  type Coffee,
  type Drink,
  type FlavourWeight,
  type LatLng,
  type Snapshot,
  type Suggestion,
  type Verdict,
} from "@/lib/types";
import type { Rim } from "../cup/cup";
import { viewOf, type View } from "../view";
import { count, peopleWords, reasonWords } from "../words";

export const LISTS = ["everyone", "been", "want", "for-you"] as const;
export type List = (typeof LISTS)[number];

/** Within a group any one will do. Every group that has something chosen has to match, on the same coffee. */
export interface Filters {
  drinks: readonly Drink[];
  flavours: readonly FlavourId[];
  verdicts: readonly Verdict[];
}

export const NO_FILTERS: Filters = { drinks: [], flavours: [], verdicts: [] };

export function filterCount({ drinks, flavours, verdicts }: Filters): number {
  return drinks.length + flavours.length + verdicts.length;
}

/** From the address, where anything can be written. */
export function readFilters(params: URLSearchParams): Filters {
  const chosen = (name: string) => new Set(params.get(name)?.split(","));
  const [drinks, flavours, verdicts] = [chosen("drink"), chosen("flavour"), chosen("verdict")];
  return {
    drinks: DRINKS.filter((drink) => drinks.has(drink)),
    flavours: FLAVOURS.map(({ id }) => id).filter((id) => flavours.has(id)),
    verdicts: VERDICTS.filter((verdict) => verdicts.has(verdict)),
  };
}

/** One café, ready to draw as a pin and a row. */
export interface CafeView {
  key: string;
  cafe: Cafe;
  name: string;
  address: string | null;
  at: LatLng;
  flavours: FlavourWeight[];
  /** My verdict. Steel where I have not been. */
  rim: Rim;
  hasBeen: boolean;
  /** Where it stands in my list. Only under Been, which is in that order. */
  place: number | null;
  /** One line per verdict that somebody gave. */
  verdicts: { verdict: Verdict; words: string }[];
  /** Why it is suggested. Only under For you. */
  reason: string | null;
  score: { value: number; of: string } | null;
}

function verdictLines(coffees: readonly Coffee[], snapshot: Snapshot, view: View): CafeView["verdicts"] {
  const latest = new Map<string, Verdict>();
  for (const coffee of coffees) if (!latest.has(coffee.userId)) latest.set(coffee.userId, coffee.verdict);
  const people = [snapshot.me, ...snapshot.following].filter(({ id }) => latest.has(id));
  return VERDICTS.flatMap((verdict) => {
    const names = people.filter(({ id }) => latest.get(id) === verdict).map(({ id }) => view.names.get(id) ?? "");
    if (names.length === 0) return [];
    const others = peopleWords(names.map((name) => (name === "You" ? "you" : name)));
    const words = {
      back: `${peopleWords(names)} would go back`,
      fine: `All right for ${others}`,
      once: `Once was enough for ${others}`,
    };
    return [{ verdict, words: words[verdict] }];
  });
}

function scoreOf(key: string, snapshot: Snapshot): CafeView["score"] {
  const { mine, following, predicted } = cafeScores(snapshot, key);
  if (mine !== null) return { value: mine, of: "You" };
  if (viewOf(snapshot).myPlaces.has(key)) return null;
  if (predicted) return { value: predicted.score, of: "Predicted" };
  return following ? { value: following.score, of: "Following" } : null;
}

function toView(group: CafeGroup, coffees: readonly Coffee[], snapshot: Snapshot): CafeView {
  const { key, cafe } = group;
  const view = viewOf(snapshot);
  const mine = view.myPlaces.get(key);
  return {
    key,
    cafe,
    name: cafe.name,
    address: cafe.address,
    at: { lat: cafe.lat, lng: cafe.lng },
    flavours: tasteProfile(coffees),
    rim: mine?.verdict ?? "none",
    hasBeen: mine !== undefined,
    place: null,
    verdicts: verdictLines(coffees, snapshot, view),
    reason: null,
    score: scoreOf(key, snapshot),
  };
}

/** The line for a suggestion, and the cup of what its advocates found there. */
export function suggestionWords({ group, advocates }: Suggestion, view: View) {
  const names = peopleWords(advocates.map(({ id, name }) => view.names.get(id) ?? name));
  return { who: `${names} would go back`, flavours: tasteProfile(group.coffees) };
}

function matches(group: CafeGroup, coffees: readonly Coffee[], { drinks, flavours, verdicts }: Filters): boolean {
  if (drinks.length + flavours.length + verdicts.length === 0) return true;
  // Someone's verdict on a café is the one from their latest coffee there.
  const latest = new Map<string, Verdict>();
  for (const { userId, verdict } of group.coffees) if (!latest.has(userId)) latest.set(userId, verdict);
  return coffees.some((coffee) => {
    const verdict = latest.get(coffee.userId);
    return (
      (drinks.length === 0 || drinks.includes(coffee.drink)) &&
      (flavours.length === 0 || flavours.some((id) => coffee.flavours.includes(id))) &&
      (verdicts.length === 0 || (verdict !== undefined && verdicts.includes(verdict)))
    );
  });
}

export function viewCafes(snapshot: Snapshot, list: List, filters: Filters): CafeView[] {
  const view = viewOf(snapshot);
  switch (list) {
    case "everyone":
      return view.groups
        .filter((group) => group.coffees.length > 0 && matches(group, group.coffees, filters))
        .map((group) => toView(group, group.coffees, snapshot));
    case "been":
      return view.myList.flatMap(({ key, place }) => {
        const group = view.byKey.get(key);
        const mine = group?.coffees.filter((coffee) => coffee.userId === snapshot.me.id) ?? [];
        return group && matches(group, mine, filters) ? [{ ...toView(group, mine, snapshot), place }] : [];
      });
    case "want":
      return snapshot.wants.flatMap(({ cafeId }) => {
        const group = view.byKey.get(view.keyOf.get(cafeId) ?? cafeId);
        return group && matches(group, group.coffees, filters) ? [toView(group, group.coffees, snapshot)] : [];
      });
    case "for-you": {
      const matchOf = new Map(view.closeness.map(({ person, match }) => [person.id, match]));
      return suggestions(snapshot)
        .filter(({ group }) => matches(group, group.coffees, filters))
        .map((suggestion) => {
          const { group, advocates, predicted } = suggestion;
          return {
            ...toView(group, group.coffees, snapshot),
            // Closest match first, which is the order the engine gives.
            verdicts: [{ verdict: "back" as const, words: suggestionWords(suggestion, view).who }],
            reason: reasonWords(
              suggestion,
              matchOf.get(advocates[0]?.id ?? ""),
              (id) => view.names.get(id) ?? "Your friend",
              (key) => view.byKey.get(key)?.cafe.name,
            ),
            score: predicted
              ? { value: predicted.score, of: `From ${count(predicted.people, "person", "people")}` }
              : null,
          };
        });
    }
  }
}
