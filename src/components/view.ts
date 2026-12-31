// What the screens look up over and over, worked out once per snapshot.
import { cafeKey, groupCafes, peopleByCloseness, scoresByPerson } from "@/lib/taste";
import { VERDICTS, type CafeGroup, type PersonMatch, type Ranking, type Snapshot, type Verdict } from "@/lib/types";
import { shortNames } from "./words";

/** A café in one person's list. */
export interface RankedCafe {
  key: string;
  cafeId: string;
  verdict: Verdict;
  /** 1 is best, counted across all three verdicts. */
  place: number;
}

export interface View {
  groups: CafeGroup[];
  byKey: ReadonlyMap<string, CafeGroup>;
  keyOf: ReadonlyMap<string, string>;
  /** Person id, then café key. People whose scores are still hidden are not in it. */
  scores: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** People I follow, closest taste first. */
  closeness: PersonMatch[];
  /** "You" for me, first names for people I follow. */
  names: ReadonlyMap<string, string>;
  /** Café keys. */
  wanted: ReadonlySet<string>;
  myList: RankedCafe[];
  myPlaces: ReadonlyMap<string, RankedCafe>;
}

/** Best first: everything someone would go back to, then what was all right, then what was not. */
export function rankedCafes(
  rankings: readonly Ranking[],
  userId: string,
  keyOf: ReadonlyMap<string, string>,
): RankedCafe[] {
  return rankings
    .filter((ranking) => ranking.userId === userId)
    .toSorted((a, b) => VERDICTS.indexOf(a.verdict) - VERDICTS.indexOf(b.verdict) || a.position - b.position)
    .map(({ cafeId, verdict }, index) => ({ key: keyOf.get(cafeId) ?? cafeId, cafeId, verdict, place: index + 1 }));
}

function build(snapshot: Snapshot): View {
  const { me, following, cafes, rankings, wants } = snapshot;
  const groups = groupCafes(snapshot);
  const keyOf = new Map(cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
  const myList = rankedCafes(rankings, me.id, keyOf);
  return {
    groups,
    byKey: new Map(groups.map((group) => [group.key, group])),
    keyOf,
    scores: scoresByPerson(snapshot),
    closeness: peopleByCloseness(snapshot),
    names: new Map([...shortNames([me, ...following]), [me.id, "You"]]),
    wanted: new Set(wants.map(({ cafeId }) => keyOf.get(cafeId) ?? cafeId)),
    myList,
    myPlaces: new Map(myList.map((ranked) => [ranked.key, ranked])),
  };
}

const views = new WeakMap<Snapshot, View>();

export function viewOf(snapshot: Snapshot): View {
  const known = views.get(snapshot);
  if (known) return known;
  const view = build(snapshot);
  views.set(snapshot, view);
  return view;
}

export const cafeHref = (key: string) => `/cafe/${encodeURIComponent(key)}`;
export const logHref = (key: string) => `/add?cafe=${encodeURIComponent(key)}`;
export const personHref = (username: string) => `/u/${username}`;
export const coffeeHref = (id: string) => `/coffee/${encodeURIComponent(id)}`;

/** Keys hold a colon, which arrives in the path as %3A. */
export function fromPath(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // A half-finished escape. It matches no café, so the page says so.
    return segment;
  }
}
