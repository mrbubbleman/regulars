// Who may see what in the demo. In live mode the database decides this; here it is the same rules as pure functions.
import type { DemoCafe, DemoFollow } from "./demo-data";
import type { State, StoredCoffee } from "./demo-store";
import { cafeKey, newestFirst } from "./taste";
import { VERDICTS, type Cafe, type PersonResult, type Profile, type Ranking } from "./types";

const DAY = 86_400_000;

export interface Shown {
  coffees: StoredCoffee[];
  rankings: Ranking[];
}

export function followState(state: State, from: string | null, to: string): DemoFollow["state"] | null {
  return state.follows.find((follow) => follow.from === from && follow.to === to)?.state ?? null;
}

export function isFollowing(state: State, id: string): boolean {
  const follow = followState(state, state.myId, id);
  return follow === "open" || follow === "approved";
}

export function toCafe({ id, placeRef, name, address, lat, lng }: DemoCafe): Cafe {
  return { id, placeRef, name, address, lat, lng };
}

/** A private person I do not follow is known by name and username only. */
export function toProfile(state: State, person: Profile): Profile {
  const known = person.id === state.myId || person.visibility === "public" || isFollowing(state, person.id);
  return known ? person : { ...person, homeCity: null };
}

export function toResult(state: State, person: Profile): PersonResult {
  const relation =
    person.id === state.myId
      ? "me"
      : isFollowing(state, person.id)
        ? "following"
        : followState(state, state.myId, person.id) === "pending"
          ? "requested"
          : "none";
  return { profile: toProfile(state, person), relation };
}

/**
 * What anyone may see of a public account: no cafés added by hand, nothing since the start of yesterday (UTC), and
 * days without times. A cut-off at midnight rather than 24 hours after each coffee, or the moment one appeared would
 * give its time away.
 */
export function publicView(state: State, id: string, now: Date): Shown {
  const startOfYesterday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - DAY;
  const places = new Map(state.cafes.filter(({ placeRef }) => placeRef !== null).map((cafe) => [cafe.id, cafe]));
  const keys = new Map(state.cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
  const coffees = state.coffees
    .filter(({ userId, cafeId, hadAt }) => userId === id && places.has(cafeId) && Date.parse(hadAt) < startOfYesterday)
    .toSorted(newestFirst);

  const latest = new Map<string | undefined, StoredCoffee>();
  for (const coffee of coffees) {
    const key = keys.get(coffee.cafeId);
    if (!latest.has(key)) latest.set(key, coffee);
  }
  // A café whose verdict differs from the coffees shown changed too recently to give away. Closing the gaps means
  // nobody can tell that something was left out.
  const rankings = VERDICTS.flatMap((verdict) =>
    state.rankings
      .filter((ranking) => ranking.userId === id && ranking.verdict === verdict)
      .toSorted((a, b) => a.position - b.position)
      .flatMap((ranking) => {
        const shown = latest.get(keys.get(ranking.cafeId));
        return shown?.verdict === verdict ? [{ ...ranking, cafeId: shown.cafeId }] : [];
      })
      .map((ranking, position) => ({ ...ranking, position })),
  );
  return {
    coffees: coffees.map((coffee) => ({
      ...coffee,
      hadAt: `${new Date(coffee.hadAt).toISOString().slice(0, 10)}T00:00:00.000Z`,
    })),
    rankings,
  };
}

/** Null when this person has shown me nothing. */
export function viewOf(state: State, person: Profile, now: Date): Shown | null {
  if (person.id === state.myId || followState(state, state.myId, person.id) === "approved") {
    return {
      coffees: state.coffees.filter(({ userId }) => userId === person.id),
      rankings: state.rankings.filter(({ userId }) => userId === person.id),
    };
  }
  return person.visibility === "public" ? publicView(state, person.id, now) : null;
}

/** Everything from me and the people I follow, and the cafés that go with it. */
export function circleView(state: State, now: Date): Shown & { cafes: DemoCafe[]; wants: State["wants"] } {
  const views = state.people
    .filter(({ id }) => id === state.myId || isFollowing(state, id))
    .flatMap((person) => viewOf(state, person, now) ?? []);
  const coffees = views.flatMap((view) => view.coffees);
  const logged = new Set(coffees.map(({ cafeId }) => cafeId));
  const wanted = new Set(state.wants.map(({ cafeId }) => cafeId));
  const cafes = state.cafes.filter(
    ({ id, createdBy, placeRef }) =>
      createdBy === state.myId || logged.has(id) || (wanted.has(id) && placeRef !== null),
  );
  const visible = new Set(cafes.map(({ id }) => id));
  return {
    coffees,
    rankings: views.flatMap((view) => view.rankings),
    cafes,
    wants: state.wants.filter(({ cafeId }) => visible.has(cafeId)),
  };
}
