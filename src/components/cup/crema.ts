import { FLAVOUR_BY_ID, type FlavourId } from "@/lib/flavours";
import type { FlavourWeight } from "@/lib/types";

const CENTRE = 50;
/** Past the edge of the coffee, so the blur never fades out inside the cup. */
const REACH = 42;
/** How far an arm turns between the middle and the edge, in radians. */
const TWIST = 1.9;
const STEPS = 9;
const START = -2.4;
/** More than this and the crema turns to mud. */
const MOST_ARMS = 5;

export interface Crema {
  /** Colour for the whole surface, under the arms. */
  base: string;
  arms: { colour: string; path: string }[];
  /** Lines along the joins between arms. */
  threads: string[];
}

/** Up to three flavours go round twice, or two of them would look like a yin and yang. */
function rounds(count: number): number {
  return count < 4 ? 2 : 1;
}

function point(angle: number, radius: number): string {
  return `${(CENTRE + radius * Math.cos(angle)).toFixed(1)} ${(CENTRE + radius * Math.sin(angle)).toFixed(1)}`;
}

/** A spiral from the middle to the edge, starting at the given angle. */
function spiral(angle: number, from = 0, to = REACH): string[] {
  return Array.from({ length: STEPS + 1 }, (_, step) => {
    const radius = from + ((to - from) * step) / STEPS;
    return point(angle + (TWIST * radius) / REACH, radius);
  });
}

function arm(from: number, to: number): string {
  const sweep = Math.max(2, Math.ceil((to - from) / 0.4));
  const rim = Array.from({ length: sweep + 1 }, (_, step) => point(from + TWIST + ((to - from) * step) / sweep, REACH));
  return `M${[...spiral(from), ...rim, ...spiral(to).toReversed()].join("L")}Z`;
}

/** Darker coffee drawn up through the crema. The same in every cup, so one flavour alone still has some depth. */
export const MARBLING = [arm(-0.5, 0.35), arm(1.5, 1.95), arm(3.3, 4.2)];

/** Weights need not add up to 1. Null means an empty cup. */
export function blend(flavours: readonly FlavourWeight[]): Crema | null {
  const shown = flavours.slice(0, MOST_ARMS);
  const strongest = shown[0];
  if (!strongest) return null;
  const base = FLAVOUR_BY_ID[strongest.id].colour;
  if (shown.length === 1) return { base, arms: [], threads: [] };

  const turns = rounds(shown.length);
  const total = shown.reduce((sum, flavour) => sum + flavour.weight, 0) * turns;
  let angle = START;
  const arms: Crema["arms"] = [];
  const threads: string[] = [];
  for (const { id, weight } of Array.from({ length: turns }, () => shown).flat()) {
    const next = angle + (weight / total) * Math.PI * 2;
    arms.push({ colour: FLAVOUR_BY_ID[id].colour, path: arm(angle, next) });
    threads.push(`M${spiral(angle, 3).join("L")}`);
    angle = next;
  }
  return { base, arms, threads };
}

/** Every flavour counts the same within one coffee. */
export function evenly(flavours: readonly FlavourId[]): FlavourWeight[] {
  return flavours.map((id) => ({ id, weight: 1 / flavours.length }));
}
