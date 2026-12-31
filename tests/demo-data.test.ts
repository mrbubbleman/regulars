import { describe, expect, test } from "vitest";
import { buildDemoData, SAMPLE_INVITE_CODE } from "@/lib/demo-data";
import { DemoRepo } from "@/lib/demo-repo";
import { cafeScores, scoresFor, settleRankings } from "@/lib/ranking";
import { groupCafes, peopleByCloseness, suggestions, weeklyStreak } from "@/lib/taste";
import { MAX_CAFE_NAME, MAX_CITY, MAX_COMMENT, MAX_NAME, MAX_NOTE, USERNAME, type Snapshot } from "@/lib/types";
import { FakeStorage } from "./helpers/fake-storage";

const START = new Date("2026-12-30T00:20:00.000Z");
const data = buildDemoData(START);
const { myId, people, cafes, coffees, rankings, follows, likes, comments, wants } = data;

async function snapshotOf(prepare?: (repo: DemoRepo) => Promise<void>): Promise<Snapshot> {
  const repo = new DemoRepo(new FakeStorage());
  await prepare?.(repo);
  const snapshot = await repo.load();
  if (!snapshot) throw new Error("Expected a snapshot");
  return snapshot;
}

const matchesOf = (snapshot: Snapshot) =>
  peopleByCloseness(snapshot).map(({ person, match }) => [person.name, match.percent, match.band]);

describe("demo data", () => {
  test("the same start date gives the same data, in new objects", () => {
    const again = buildDemoData(START);
    expect(again).toEqual(data);
    expect(again.coffees[0]).not.toBe(data.coffees[0]);
  });

  test.each(["2026-12-30T00:00:00.000Z", "2027-03-01T23:59:59.999Z", "2031-06-15T12:00:00.000Z"])(
    "started at %s, everything is in the past and the newest is recent",
    (iso) => {
      const start = new Date(iso);
      const built = buildDemoData(start);
      const times = built.coffees.map(({ hadAt }) => Date.parse(hadAt));
      expect(Math.max(...times)).toBeLessThan(start.getTime());
      expect(start.getTime() - Math.max(...times)).toBeLessThan(2 * 86_400_000);
      expect(start.getTime() - Math.min(...times)).toBeLessThan(60 * 86_400_000);
      for (const { createdAt } of built.comments) expect(Date.parse(createdAt)).toBeLessThan(start.getTime());
      for (const { addedAt } of built.wants) expect(Date.parse(addedAt)).toBeLessThan(start.getTime());
    },
  );

  test("ids and usernames are unique and every reference resolves", () => {
    for (const rows of [people, cafes, coffees, comments]) {
      expect(new Set(rows.map(({ id }) => id)).size).toBe(rows.length);
    }
    expect(new Set(people.map(({ username }) => username)).size).toBe(people.length);
    const personIds = new Set(people.map(({ id }) => id));
    const cafeIds = new Set(cafes.map(({ id }) => id));
    const coffeeIds = new Set(coffees.map(({ id }) => id));
    for (const { userId, cafeId } of [...coffees, ...rankings]) {
      expect(personIds).toContain(userId);
      expect(cafeIds).toContain(cafeId);
    }
    for (const { coffeeId, userId } of likes) {
      expect(coffeeIds).toContain(coffeeId);
      expect(personIds).toContain(userId);
    }
    for (const { from, to } of follows) {
      expect(personIds).toContain(from);
      expect(personIds).toContain(to);
    }
    for (const { cafeId } of wants) expect(cafeIds).toContain(cafeId);
    expect(data.invites.map(({ code }) => code)).toEqual([SAMPLE_INVITE_CODE]);
  });

  test("every list is complete and agrees with the latest coffees", () => {
    const byRow = (a: { userId: string; cafeId: string }, b: { userId: string; cafeId: string }) =>
      `${a.userId}${a.cafeId}` < `${b.userId}${b.cafeId}` ? -1 : 1;
    expect(settleRankings(rankings, coffees, cafes).toSorted(byRow)).toEqual(rankings.toSorted(byRow));
  });

  test("likes and comments come from people who can see the coffee, after it was had", () => {
    const canSee = (viewer: string, owner: string) =>
      viewer === owner ||
      people.some(({ id, visibility }) => id === owner && visibility === "public") ||
      follows.some(({ from, to, state }) => from === viewer && to === owner && state === "approved");
    const byId = new Map(coffees.map((coffee) => [coffee.id, coffee]));
    for (const { coffeeId, userId } of likes) expect(canSee(userId, byId.get(coffeeId)?.userId ?? "")).toBe(true);
    for (const { coffeeId, authorId, createdAt } of comments) {
      expect(canSee(authorId, byId.get(coffeeId)?.userId ?? "")).toBe(true);
      expect(createdAt > (byId.get(coffeeId)?.hadAt ?? "~")).toBe(true);
    }
  });

  test("everything respects the product limits and the copy rules", () => {
    for (const { note, flavours, photoUrl } of coffees) {
      expect(note.length).toBeLessThanOrEqual(MAX_NOTE);
      expect(note).not.toMatch(/[!\u2013\u2014]/);
      expect(flavours.length).toBeGreaterThanOrEqual(1);
      expect(flavours.length).toBeLessThanOrEqual(4);
      expect(new Set(flavours).size).toBe(flavours.length);
      expect(photoUrl).toBeNull();
    }
    for (const { text } of comments) {
      expect(text.length).toBeLessThanOrEqual(MAX_COMMENT);
      expect(text).not.toMatch(/[!\u2013\u2014]/);
    }
    for (const { name, username, homeCity } of people) {
      expect(name.length).toBeLessThanOrEqual(MAX_NAME);
      expect(username).toMatch(USERNAME);
      expect(homeCity?.length ?? 0).toBeLessThanOrEqual(MAX_CITY);
    }
    for (const cafe of cafes) {
      expect(cafe.name.length).toBeLessThanOrEqual(MAX_CAFE_NAME);
      expect(Math.abs(cafe.lat - 51.455)).toBeLessThan(0.03);
      expect(Math.abs(cafe.lng + 2.585)).toBeLessThan(0.04);
      expect(cafe.placeRef ?? "demo:").toMatch(/^demo:/);
    }
    expect(cafes.some(({ name }) => name.length === 40)).toBe(true);
  });
});

describe("what the demo shows", () => {
  test("every band, and each person lands where their notes say", async () => {
    const snapshot = await snapshotOf();
    expect(matchesOf(snapshot)).toMatchInlineSnapshot(`
      [
        [
          "Priya Nair",
          84,
          "close",
        ],
        [
          "Owen Pugh",
          55,
          "some",
        ],
        [
          "Tom Ellery",
          44,
          "some",
        ],
        [
          "Marcin Zielak",
          13,
          "different",
        ],
        [
          "Isla Brennan",
          null,
          "unknown",
        ],
      ]
    `);
    const [priya] = peopleByCloseness(snapshot);
    expect(priya?.match.shared.slice(0, 2).toSorted()).toEqual(["chocolate", "nutty"]);
    expect(priya?.match.disagreedCafes).toEqual(["demo:fourpenny"]);
  });

  test("scores for everyone who has ranked enough, and Isla's still hidden", async () => {
    const { me, following, rankings: ranked } = await snapshotOf();
    for (const { id, name } of [me, ...following]) {
      expect(scoresFor(ranked, id) === null).toBe(name === "Isla Brennan");
    }
    const scores = cafeScores(await snapshotOf(), "demo:tidewheel");
    expect(scores.mine).toBe(9.7);
    expect(scores.following?.people).toBe(4);
    expect(scores.predicted?.people).toBe(4);
  });

  test("a duplicate row, regulars and a changed verdict", async () => {
    const snapshot = await snapshotOf();
    const groups = groupCafes(snapshot);
    expect(groups).toHaveLength(snapshot.cafes.length - 1);
    const regulars = Object.fromEntries(groups.map(({ key, regulars }) => [key, regulars.map(({ name }) => name)]));
    expect(regulars).toMatchObject({
      "demo:tidewheel": ["Jess Harding"],
      "demo:lamplight": ["Priya Nair"],
      "demo:odd-socks": ["Marcin Zielak"],
      "demo:blue-ledger": [],
    });
    const mine = groups.find(({ key }) => key === "demo:blue-ledger")?.coffees.filter(({ userId }) => userId === myId);
    expect(mine?.map(({ verdict }) => verdict)).toEqual(["once", "back"]);
  });

  test("suggestions with a reason and a predicted score, without the place a close match disliked", async () => {
    const found = suggestions(await snapshotOf());
    const keys = found.map(({ group }) => group.key);
    expect(keys).toEqual(expect.arrayContaining(["demo:penny-alder", "demo:gannet", "demo:salt-pigeon"]));
    expect(keys).not.toContain("demo:marrow");
    const pennyAlder = found.find(({ group }) => group.key === "demo:penny-alder");
    expect(pennyAlder?.advocates.map(({ name }) => name)).toEqual(["Priya Nair"]);
    expect(pennyAlder?.reasonFlavours).toContain("chocolate");
    expect(pennyAlder?.predicted?.people).toBe(2);
  });

  test("Nadia is worth accepting: she matches and brings a new café", async () => {
    const joined = await snapshotOf((repo) => repo.acceptInvite(SAMPLE_INVITE_CODE));
    expect(matchesOf(joined)[0]).toMatchInlineSnapshot(`
      [
        "Nadia Rahman",
        95,
        "close",
      ]
    `);
    expect(suggestions(joined).map(({ group }) => group.key)).toContain("demo:picton-hatch");
  });

  test("someone waiting, someone not followed back, likes, comments and wants", async () => {
    const snapshot = await snapshotOf();
    expect(snapshot.requests.map(({ name }) => name)).toEqual(["Grace Adeyemi"]);
    const followed = new Set(snapshot.following.map(({ id }) => id));
    expect(snapshot.followers.filter(({ id }) => !followed.has(id)).map(({ name }) => name)).toEqual(["Callum Reid"]);
    expect(snapshot.likes.length).toBeGreaterThan(10);
    expect(snapshot.comments.length).toBeGreaterThan(10);
    expect(snapshot.wants).toHaveLength(2);
  });

  test("Jess has a streak of six or seven weeks, whatever day it is and wherever the browser is", () => {
    for (let day = 0; day < 14; day += 1) {
      for (const hour of [0, 9, 23]) {
        const start = new Date(Date.UTC(2026, 11, 28 + day, hour, 30));
        const mine = buildDemoData(start).coffees.filter(({ userId }) => userId === myId);
        for (const zone of ["Europe/London", "Pacific/Auckland", "Pacific/Honolulu"]) {
          expect([6, 7]).toContain(weeklyStreak(mine, start, zone));
        }
      }
    }
  });
});
