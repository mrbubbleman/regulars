import type { Draft } from "@/lib/draft";
import { cafeKey } from "@/lib/taste";
import type { Cafe, CafeGroup, Drink, LatLng, NewCafe } from "@/lib/types";
import { metresBetween } from "./locate";

export type CafeOption = Cafe | NewCafe;

/** Walking distance. */
const NEARBY_METRES = 1500;

export function optionKey(cafe: CafeOption): string {
  return "id" in cafe ? cafeKey(cafe) : (cafe.placeRef ?? `${cafe.name}:${cafe.lat},${cafe.lng}`);
}

/** Cafés I have been to, latest first, then the rest of the map. */
export function knownCafes(groups: readonly CafeGroup[], myId: string): Cafe[] {
  const mine = (group: CafeGroup) => group.coffees.find((coffee) => coffee.userId === myId);
  const visited = groups
    .flatMap((group) => {
      const latest = mine(group);
      return latest ? [{ group, at: Date.parse(latest.hadAt) }] : [];
    })
    .toSorted((a, b) => b.at - a.at)
    .map(({ group }) => group);
  return [...visited, ...groups.filter((group) => !mine(group))].map((group) => group.cafe);
}

/** What I had here last time. */
export function usualDrink(groups: readonly CafeGroup[], cafe: Draft["cafe"], myId: string): Drink | null {
  if (!cafe) return null;
  const group = groups.find((candidate) => candidate.key === optionKey(cafe));
  return group?.coffees.find((coffee) => coffee.userId === myId)?.drink ?? null;
}

/** Search results may include cafés already on the map. Those keep the row we have. */
export function withoutKnown(places: readonly NewCafe[], known: readonly Cafe[]): NewCafe[] {
  const refs = new Set(known.map((cafe) => cafe.placeRef));
  return places.filter((place) => !refs.has(place.placeRef));
}

export function isNear(cafe: LatLng, here: LatLng): boolean {
  return metresBetween(here, cafe) <= NEARBY_METRES;
}

export function nearestFirst(known: readonly Cafe[], places: readonly NewCafe[], here: LatLng): CafeOption[] {
  const near = known.filter((cafe) => isNear(cafe, here));
  return [...near, ...withoutKnown(places, known)].toSorted((a, b) => metresBetween(here, a) - metresBetween(here, b));
}

export function matching(known: readonly Cafe[], query: string): Cafe[] {
  const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("en-GB");
  const words = plain(query).split(/\s+/).filter(Boolean);
  return known.filter((cafe) => {
    const text = plain(`${cafe.name} ${cafe.address ?? ""}`);
    return words.every((word) => text.includes(word));
  });
}
