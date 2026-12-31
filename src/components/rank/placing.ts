// Where a café stands while it is being compared. rankStep does the search; this turns its answers into a list.
import { rankStep } from "@/lib/ranking";
import type { RankStep } from "@/lib/types";
import type { RankedCafe } from "../view";

export type Answer = "better" | "worse";

/** The address keeps the answers, so a refresh carries on from the same question. */
export function readAnswers(text: string | null): Answer[] {
  return [...(text ?? "")].flatMap((letter): Answer[] =>
    letter === "b" ? ["better"] : letter === "w" ? ["worse"] : [],
  );
}

export function writeAnswers(answers: readonly Answer[]): string {
  return answers.map((answer) => answer.charAt(0)).join("");
}

export function positionOf(step: RankStep): number {
  return step.kind === "done" ? step.position : step.skipTo;
}

/** The upper half is never the smaller one, so always answering "better" asks the most. */
export function mostLeft(others: readonly string[], answers: readonly Answer[]): number {
  const asked = [...answers];
  while (rankStep(others, asked).kind === "compare") asked.push("better");
  return asked.length - answers.length;
}

/** The whole list with one café moved within its verdict. */
export function withPlaced(list: readonly RankedCafe[], placed: RankedCafe, position: number): RankedCafe[] {
  const others = list.filter((ranked) => ranked.key !== placed.key);
  const same = others.filter((ranked) => ranked.verdict === placed.verdict);
  const following = same[position];
  const lastOfVerdict = same.at(-1);
  const at = following
    ? others.indexOf(following)
    : lastOfVerdict
      ? others.indexOf(lastOfVerdict) + 1
      : list.indexOf(placed);
  return others.toSpliced(at, 0, placed).map((ranked, index) => ({ ...ranked, place: index + 1 }));
}
