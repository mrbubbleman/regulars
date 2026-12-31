// Turns domain results into sentences.
import { FLAVOUR_BY_ID, type FlavourId } from "@/lib/flavours";
import {
  SCORES_FROM,
  type Coffee,
  type Drink,
  type Profile,
  type Suggestion,
  type TasteMatch,
  type Verdict,
} from "@/lib/types";

const DAY = 86_400_000;
/** As many coffees as the taste engine needs from each person. */
const COMPARABLE = 3;

/** As I say it. */
export const VERDICT_WORDS: Record<Verdict, string> = {
  back: "I’d go back",
  fine: "It was all right",
  once: "Once was enough",
};

const THEIR_WORDS: Record<Verdict, string> = {
  back: "Would go back",
  fine: "It was all right",
  once: "Once was enough",
};

export function verdictWords(verdict: Verdict, isMine: boolean): string {
  return (isMine ? VERDICT_WORDS : THEIR_WORDS)[verdict];
}

const DRINK_WORDS: Record<Drink, string> = {
  Espresso: "an espresso",
  Filter: "a filter coffee",
  "Flat white": "a flat white",
  Latte: "a latte",
  Cappuccino: "a cappuccino",
  Cortado: "a cortado",
  "Cold brew": "a cold brew",
  "Something else": "a coffee",
};

/** "a flat white" */
export function drinkWords(drink: Drink): string {
  return DRINK_WORDS[drink];
}

export function joinWords(words: readonly string[]): string {
  if (words.length < 2) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** "chocolate and nutty" */
export function flavourWords(ids: readonly FlavourId[]): string {
  return joinWords(ids.map((id) => FLAVOUR_BY_ID[id].label.toLowerCase()));
}

export function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "1 café", "8 cafés" */
export function count(number: number, one: string, many = `${one}s`): string {
  return `${number} ${number === 1 ? one : many}`;
}

export function firstName({ name }: Profile): string {
  return name.split(/\s+/)[0] ?? name;
}

/** First names, unless two people share one. */
export function shortNames(people: readonly Profile[]): Map<string, string> {
  const seen = new Map<string, number>();
  for (const person of people) seen.set(firstName(person), (seen.get(firstName(person)) ?? 0) + 1);
  return new Map(
    people.map((person) => [person.id, seen.get(firstName(person)) === 1 ? firstName(person) : person.name]),
  );
}

/** Days from public pages are midnight UTC. Read anywhere to the west, they would become the day before. */
export function isDayOnly(iso: string): boolean {
  return Date.parse(iso) % DAY === 0;
}

const FORMATS = [undefined, "UTC"].map((timeZone) => ({
  dayAndMonth: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone }),
  withYear: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone }),
}));

/** The day, never the time. */
export function whenWords(iso: string, now: Date): string {
  const then = new Date(iso);
  const dayOnly = isDayOnly(iso);
  const thenDay = dayOnly ? then.getTime() : Date.UTC(then.getFullYear(), then.getMonth(), then.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today - thenDay) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  const format = FORMATS[dayOnly ? 1 : 0];
  const isThisYear = new Date(thenDay).getUTCFullYear() === now.getFullYear();
  return (isThisYear ? format?.dayAndMonth : format?.withYear)?.format(then) ?? "";
}

/** The zone to count someone's weeks in. */
export function zoneFor(coffees: readonly Coffee[]): string {
  const isPublicView = coffees.length > 0 && coffees.every(({ hadAt }) => isDayOnly(hadAt));
  return isPublicView ? "UTC" : new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** "You, Priya and 2 others". Long lists are cut so a row stays two lines. */
export function peopleWords(names: readonly string[], most = 3): string {
  if (names.length <= most) return joinWords(names);
  const shown = names.slice(0, most - 1);
  return joinWords([...shown, `${names.length - shown.length} others`]);
}

/** What to do before scores show. Null once they do. */
export function moreForScores(ranked: number, who: { isMe: true } | { isMe: false; name: string }): string | null {
  const more = SCORES_FROM - ranked;
  if (more <= 0) return null;
  if (who.isMe) return `Rank ${count(more, "more café")} to see scores.`;
  return `Scores show from ${SCORES_FROM} cafés. ${who.name} has ${ranked}.`;
}

/** The reason that goes with a match percentage, or what is missing before there can be one. */
export function matchWords(
  match: TasteMatch,
  counts: { mine: number; theirs: number },
  name: string,
  cafeNameOf: (key: string) => string | undefined,
): string {
  const cafes = (keys: readonly string[]) => joinWords(keys.flatMap((key) => cafeNameOf(key) ?? []).slice(0, 2));
  if (match.percent === null) {
    const mine = Math.max(0, COMPARABLE - counts.mine);
    const theirs = Math.max(0, COMPARABLE - counts.theirs);
    if (mine > 0 && theirs > 0) return `You both need to log a few more coffees before your taste can be compared.`;
    return mine > 0
      ? `Log ${count(mine, "more coffee")} to compare your taste with ${name}’s.`
      : `${name} needs ${count(theirs, "more coffee")} before your taste can be compared.`;
  }
  const disagreed = cafes(match.disagreedCafes);
  if (match.band === "different") {
    return disagreed
      ? `You go for different flavours, and disagree about ${disagreed}.`
      : "You go for different flavours.";
  }
  if (match.shared.length > 0) return `You both go for ${flavourWords(match.shared.slice(0, 3))}.`;
  const agreed = cafes(match.agreedCafes);
  if (agreed) return `You agree about ${agreed}.`;
  return match.band === "close" ? "You have close taste." : "You share some of the same taste.";
}

/** Why a suggestion is there. Always says something true, even when no flavours are shared. */
export function reasonWords(
  { advocates, reasonFlavours }: Suggestion,
  match: TasteMatch | undefined,
  nameOf: (id: string) => string,
  cafeNameOf: (key: string) => string | undefined,
): string {
  if (reasonFlavours.length > 0) {
    const which = reasonFlavours.length === 1 ? "which you go for too" : "and you go for those too";
    return `They found ${flavourWords(reasonFlavours)} here, ${which}.`;
  }
  const closest = advocates[0];
  if (!closest || !match) return "";
  const name = nameOf(closest.id);
  if (match.band === "unknown") return `${name} has not logged enough coffees to compare with yours yet.`;
  if (match.band === "different") return `${name} likes different flavours from you, so this may be a surprise.`;
  const agreed = match.agreedCafes.flatMap((key) => cafeNameOf(key) ?? []).slice(0, 2);
  if (agreed.length > 0) return `You and ${name} agree about ${joinWords(agreed)}.`;
  return match.band === "close" ? `You and ${name} have close taste.` : `You and ${name} share some of the same taste.`;
}
