import { friendsByCloseness, groupCafes, suggestions, tasteProfile } from "@/lib/taste";
import type { CafeGroup, Coffee, FlavourWeight, LatLng, Snapshot } from "@/lib/types";
import type { Rim } from "../cup/cup";
import { peopleWords, reasonWords, shortNames } from "../words";

export const FILTERS = ["everyone", "me", "new"] as const;
export type Filter = (typeof FILTERS)[number];

export interface CoffeeView {
  coffee: Coffee;
  who: string;
}

/** One café, ready to draw as a pin and a row. */
export interface CafeView {
  key: string;
  name: string;
  address: string | null;
  at: LatLng;
  flavours: FlavourWeight[];
  rim: Rim;
  /** "You and Priya would go back" */
  goBack: string | null;
  /** "Once was enough for Marcin" */
  once: string | null;
  /** Why it is suggested. Only under New to me. */
  reason: string | null;
  /** "Priya is a regular" */
  regulars: string | null;
  coffees: CoffeeView[];
}

function rimFor(back: number, once: number, mine: boolean | undefined): Rim {
  if (back === once) return mine === undefined ? "undecided" : mine ? "go-back" : "once";
  return back > once ? "go-back" : "once";
}

function toView(group: CafeGroup, coffees: Coffee[], snapshot: Snapshot, names: Map<string, string>): CafeView {
  const latest = new Map<string, boolean>();
  for (const coffee of coffees) if (!latest.has(coffee.userId)) latest.set(coffee.userId, coffee.goBack);

  const meFirst = [snapshot.me, ...snapshot.friends].filter((person) => latest.has(person.id));
  const nameOf = (id: string) => (id === snapshot.me.id ? "You" : (names.get(id) ?? "A friend"));
  const back = meFirst.filter((person) => latest.get(person.id)).map((person) => nameOf(person.id));
  const once = meFirst.filter((person) => !latest.get(person.id)).map((person) => nameOf(person.id));
  const regulars = group.regulars.filter((person) => latest.has(person.id)).map((person) => nameOf(person.id));
  const areRegulars = regulars.length === 1 && regulars[0] !== "You" ? "is a regular" : "are regulars";

  return {
    key: group.key,
    name: group.cafe.name,
    address: group.cafe.address,
    at: { lat: group.cafe.lat, lng: group.cafe.lng },
    flavours: tasteProfile(coffees),
    rim: rimFor(back.length, once.length, latest.get(snapshot.me.id)),
    goBack: back.length > 0 ? `${peopleWords(back)} would go back` : null,
    once: once.length > 0 ? `Once was enough for ${peopleWords(once.map((n) => (n === "You" ? "you" : n)))}` : null,
    reason: null,
    regulars:
      regulars.length > 0
        ? regulars.length === 1 && regulars[0] === "You"
          ? "You are a regular"
          : `${peopleWords(regulars)} ${areRegulars}`
        : null,
    coffees: coffees.map((coffee) => ({ coffee, who: nameOf(coffee.userId) })),
  };
}

export function viewCafes(snapshot: Snapshot, filter: Filter): CafeView[] {
  const names = shortNames([snapshot.me, ...snapshot.friends]);
  if (filter === "new") {
    const matches = new Map(friendsByCloseness(snapshot).map(({ friend, match }) => [friend.id, match]));
    const cafeNames = new Map(groupCafes(snapshot).map((group) => [group.key, group.cafe.name]));
    return suggestions(snapshot).map((suggestion) => {
      const { group, advocates } = suggestion;
      const match = matches.get(advocates[0]?.id ?? "");
      return {
        ...toView(group, group.coffees, snapshot, names),
        // Closest match first, which is the order the engine gives.
        goBack: `${peopleWords(advocates.map((person) => names.get(person.id) ?? person.name))} would go back`,
        reason: reasonWords(
          suggestion,
          match,
          (id) => names.get(id) ?? "Your friend",
          (key) => cafeNames.get(key),
        ),
      };
    });
  }
  return groupCafes(snapshot).flatMap((group) => {
    if (filter === "everyone") return [toView(group, group.coffees, snapshot, names)];
    const mine = group.coffees.filter((coffee) => coffee.userId === snapshot.me.id);
    return mine.length > 0 ? [toView(group, mine, snapshot, names)] : [];
  });
}
