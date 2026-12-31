import { USERNAME } from "@/lib/types";

const MIN = 3;
const MAX = 20;

/** Letters that do not come apart into a plain letter and an accent. */
const PLAIN: Readonly<Record<string, string>> = { ł: "l", ø: "o", đ: "d", ð: "d", ß: "ss", æ: "ae", œ: "oe", þ: "th" };

/** What someone types, in the form it is stored. */
export function tidyUsername(typed: string): string {
  return typed.trim().replace(/^@/, "").toLowerCase();
}

/** What to change. Null when it fits the rules, which does not yet mean that it is free. */
export function usernameProblem(username: string): string | null {
  if (USERNAME.test(username)) return null;
  if (username === "") return "Choose a username.";
  if (/[^a-z0-9_]/.test(username)) return "Use only a to z, 0 to 9 and underscore, with no spaces or accents.";
  const over = username.length - MAX;
  return over > 0 ? `Too long by ${over}.` : `Too short by ${MIN - username.length}.`;
}

/** "Łukasz Żak" gives "lukasz_zak". Empty when the name has no letters we can use. */
export function suggestUsername(name: string): string {
  const plain = name
    .toLowerCase()
    .replace(/[łøđðßæœþ]/g, (letter) => PLAIN[letter] ?? "")
    .normalize("NFD")
    .replace(/\p{M}|['’.]/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX)
    .replace(/_+$/, "");
  return plain.length < MIN ? "" : plain;
}
