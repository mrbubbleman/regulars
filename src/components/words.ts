// Turns domain results into sentences.
import { FLAVOUR_BY_ID, type FlavourId } from "@/lib/flavours";
import type { Profile, Suggestion, TasteMatch } from "@/lib/types";

const DAY = 86_400_000;
const dayAndMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });
const withYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function joinWords(words: readonly string[]): string {
  if (words.length < 2) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** "chocolate and nutty" */
export function flavourWords(ids: readonly FlavourId[]): string {
  return joinWords(ids.map((id) => FLAVOUR_BY_ID[id].label.toLowerCase()));
}

/** First names, unless two people share one. */
export function shortNames(people: readonly Profile[]): Map<string, string> {
  const first = (person: Profile) => person.name.split(/\s+/)[0] ?? person.name;
  const seen = new Map<string, number>();
  for (const person of people) seen.set(first(person), (seen.get(first(person)) ?? 0) + 1);
  return new Map(people.map((person) => [person.id, seen.get(first(person)) === 1 ? first(person) : person.name]));
}

export function whenWords(iso: string, now: Date): string {
  const then = new Date(iso);
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(then)) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return (then.getFullYear() === now.getFullYear() ? dayAndMonth : withYear).format(then);
}

/** "You, Priya and 2 others". Long lists are cut so a row stays two lines. */
export function peopleWords(names: readonly string[], most = 3): string {
  if (names.length <= most) return joinWords(names);
  const shown = names.slice(0, most - 1);
  return joinWords([...shown, `${names.length - shown.length} others`]);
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
