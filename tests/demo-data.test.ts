import { describe, expect, test } from "vitest";
import { buildDemoData, SAMPLE_INVITE_CODE } from "@/lib/demo-data";
import { friendsByCloseness, groupCafes, suggestions } from "@/lib/taste";
import { MAX_CAFE_NAME, MAX_NAME, MAX_NOTE, type Snapshot } from "@/lib/types";

const START = new Date("2026-12-30T00:20:00.000Z");
const data = buildDemoData(START);
const { me, friends, cafes, coffees, invite } = data;
const snapshot: Snapshot = { me, friends, cafes, coffees };

describe("demo data", () => {
  test("the same start date gives the same data, in new objects", () => {
    const again = buildDemoData(START);
    expect(again).toEqual(data);
    expect(again.coffees[0]).not.toBe(data.coffees[0]);
  });

  test.each(["2026-12-30T00:00:00.000Z", "2027-03-01T23:59:59.999Z", "2031-06-15T12:00:00.000Z"])(
    "started at %s, every coffee is in the past and the newest is recent",
    (iso) => {
      const start = new Date(iso);
      const built = buildDemoData(start);
      const times = [...built.coffees, ...built.invite.coffees].map(({ hadAt }) => Date.parse(hadAt));
      expect(Math.max(...times)).toBeLessThan(start.getTime());
      expect(start.getTime() - Math.max(...times)).toBeLessThan(2 * 86_400_000);
      expect(start.getTime() - Math.min(...times)).toBeLessThan(60 * 86_400_000);
    },
  );

  test("ids are unique and every reference resolves", () => {
    const allCoffees = [...coffees, ...invite.coffees];
    expect(new Set(allCoffees.map(({ id }) => id)).size).toBe(allCoffees.length);
    expect(new Set(cafes.map(({ id }) => id)).size).toBe(cafes.length);
    const people = new Set([me, ...friends].map(({ id }) => id));
    const cafeIds = new Set(cafes.map(({ id }) => id));
    for (const { userId, cafeId } of coffees) {
      expect(people).toContain(userId);
      expect(cafeIds).toContain(cafeId);
    }
    const inviteCafeIds = new Set(invite.cafes.map(({ id }) => id));
    for (const { userId, cafeId } of invite.coffees) {
      expect(userId).toBe(invite.inviter.id);
      expect(inviteCafeIds).toContain(cafeId);
    }
    expect(people).not.toContain(invite.inviter.id);
    expect(invite.code).toBe(SAMPLE_INVITE_CODE);
  });

  test("everything respects the product limits and stays in Bristol", () => {
    for (const { note, flavours, photoUrl } of [...coffees, ...invite.coffees]) {
      expect(note.length).toBeLessThanOrEqual(MAX_NOTE);
      expect(note).not.toMatch(/[!\u2013\u2014]/);
      expect(flavours.length).toBeGreaterThanOrEqual(1);
      expect(flavours.length).toBeLessThanOrEqual(4);
      expect(new Set(flavours).size).toBe(flavours.length);
      expect(photoUrl).toBeNull();
    }
    for (const { name } of [me, ...friends, invite.inviter]) expect(name.length).toBeLessThanOrEqual(MAX_NAME);
    for (const cafe of [...cafes, ...invite.cafes]) {
      expect(cafe.name.length).toBeLessThanOrEqual(MAX_CAFE_NAME);
      expect(Math.abs(cafe.lat - 51.455)).toBeLessThan(0.03);
      expect(Math.abs(cafe.lng + 2.585)).toBeLessThan(0.04);
    }
    expect(cafes.some(({ name }) => name.length === 40)).toBe(true);
  });

  test("every band shows, and each friend lands where their notes say", () => {
    const ranked = friendsByCloseness(snapshot);
    expect(ranked.map(({ friend, match }) => [friend.name, match.band])).toEqual([
      ["Priya Nair", "close"],
      ["Owen Pugh", "some"],
      ["Tom Ellery", "some"],
      ["Marcin Zielak", "different"],
      ["Isla Brennan", "unknown"],
    ]);
    expect(ranked[0]?.match.shared.slice(0, 2)).toEqual(["chocolate", "nutty"]);
    expect(ranked[0]?.match.disagreedCafes).toEqual(["demo:fourpenny"]);
  });

  test("shows a duplicate row, regulars and a changed verdict", () => {
    const groups = groupCafes(snapshot);
    expect(groups).toHaveLength(cafes.length - 1);
    const regulars = Object.fromEntries(groups.map(({ key, regulars }) => [key, regulars.map(({ name }) => name)]));
    expect(regulars).toMatchObject({
      "demo:tidewheel": ["Jess Harding"],
      "demo:lamplight": ["Priya Nair"],
      "demo:odd-socks": ["Marcin Zielak"],
      "demo:blue-ledger": [],
    });
    const mine = groups.find(({ key }) => key === "demo:blue-ledger")?.coffees.filter(({ userId }) => userId === me.id);
    expect(mine?.map(({ goBack }) => goBack)).toEqual([false, true]);
  });

  test("suggests places with a reason, and drops the one a close match disliked", () => {
    const found = suggestions(snapshot);
    const keys = found.map(({ group }) => group.key);
    expect(keys).toContain("demo:penny-alder");
    expect(keys).toContain("demo:gannet");
    expect(keys).not.toContain("demo:marrow");
    const pennyAlder = found.find(({ group }) => group.key === "demo:penny-alder");
    expect(pennyAlder?.advocates.map(({ name }) => name)).toEqual(["Priya Nair"]);
    expect(pennyAlder?.reasonFlavours).toContain("chocolate");
  });

  test("Nadia is worth accepting: she matches and brings a new café", () => {
    const joined: Snapshot = {
      me,
      friends: [...friends, invite.inviter],
      cafes: [...cafes, ...invite.cafes.filter(({ id }) => cafes.every((cafe) => cafe.id !== id))],
      coffees: [...coffees, ...invite.coffees],
    };
    const nadia = friendsByCloseness(joined).find(({ friend }) => friend.id === invite.inviter.id);
    expect(nadia?.match.band).toBe("close");
    expect(suggestions(joined).map(({ group }) => group.key)).toContain("demo:picton-hatch");
  });
});
