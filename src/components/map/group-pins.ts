import type { LatLng } from "@/lib/types";

/** Pins closer than this, in CSS pixels, would cover each other's touch area. */
const APART = 40;
const TILE = 512;

export interface PinGroup<T> {
  /** The one drawn on top. */
  lead: T;
  members: T[];
}

function project({ lat, lng }: LatLng, zoom: number): { x: number; y: number } {
  const world = TILE * 2 ** zoom;
  const sine = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * world,
    y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * world,
  };
}

/** Groups only what would overlap at this zoom. The selected pin always stands alone, so it never disappears. */
export function groupPins<T extends { key: string; at: LatLng }>(
  pins: readonly T[],
  zoom: number,
  selected: string | null,
): PinGroup<T>[] {
  const groups: (PinGroup<T> & { x: number; y: number })[] = [];
  for (const pin of pins) {
    const { x, y } = project(pin.at, zoom);
    const near =
      pin.key === selected
        ? undefined
        : groups.find((group) => group.lead.key !== selected && Math.hypot(group.x - x, group.y - y) < APART);
    if (near) near.members.push(pin);
    else groups.push({ lead: pin, members: [pin], x, y });
  }
  return groups.map(({ lead, members }) => ({ lead, members }));
}
