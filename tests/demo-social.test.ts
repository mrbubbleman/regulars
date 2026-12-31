import * as fc from "fast-check";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SAMPLE_INVITE_CODE } from "@/lib/demo-data";
import { DemoRepo } from "@/lib/demo-repo";
import { rankStep } from "@/lib/ranking";
import { cafeKey } from "@/lib/taste";
import { VERDICTS, type NewCoffee, type ProfileEdit, type Snapshot, type Verdict } from "@/lib/types";
import { FakeStorage } from "./helpers/fake-storage";

const STATE_KEY = "regulars:demo:v2";
const JESS: ProfileEdit = {
  name: "Jess Harding",
  username: "jessharding",
  homeCity: "Bristol",
  visibility: "private",
};
const uuid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;

let storage: FakeStorage;
let repo: DemoRepo;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T17:00:00.000Z") });
  storage = new FakeStorage();
  repo = new DemoRepo(storage);
});
afterEach(() => {
  vi.useRealTimers();
});

function need<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("Expected a value");
  return value;
}

const loaded = async (): Promise<Snapshot> => need(await repo.load());

/** Everyone in the demo by username, whatever I may see of them. */
async function idOf(username: string): Promise<string> {
  return need(await repo.loadProfile(username)).profile.id;
}

async function pageOf(username: string) {
  const { content } = need(await repo.loadProfile(username));
  if (content.kind === "hidden") throw new Error("Expected to see the page");
  return content;
}

const coffee = (n: number, cafe: NewCoffee["cafe"], verdict: Verdict = "back"): NewCoffee => ({
  id: uuid(n),
  cafe,
  drink: "Filter",
  flavours: ["berry"],
  verdict,
  note: "",
  photo: null,
});
const edit = (verdict: Verdict) => ({
  drink: "Filter" as const,
  flavours: ["berry" as const],
  verdict,
  note: "",
  photo: { kind: "keep" as const },
});
const place = (ref: string | null, name = "Corner Hatch") => ({
  placeRef: ref,
  name,
  address: null,
  lat: 51.45,
  lng: -2.59,
});

/** My list for one verdict, best first, by café key. */
function myList({ me, cafes, rankings }: Snapshot, verdict: Verdict): string[] {
  const keys = new Map(cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
  return rankings
    .filter((row) => row.userId === me.id && row.verdict === verdict)
    .toSorted((a, b) => a.position - b.position)
    .map(({ cafeId }) => need(keys.get(cafeId)));
}
const rowFor = ({ cafes }: Snapshot, key: string) => need(cafes.find((cafe) => cafeKey(cafe) === key));

const BACK = ["demo:tidewheel", "demo:mabel", "demo:lamplight", "demo:fourpenny"];

describe("ranking", () => {
  test("a new café goes in the middle of its list, and comparisons place it from there", async () => {
    const { cafeId, unranked } = await repo.addCoffee(coffee(1, place("osm:N1")));
    expect(unranked).toBe(true);
    expect(myList(await loaded(), "back")).toEqual([...BACK.slice(0, 2), "osm:N1", ...BACK.slice(2)]);
    // Skipping at once leaves it exactly there.
    const step = rankStep(BACK, []);
    expect(step).toMatchObject({ kind: "compare", skipTo: 2 });
    await repo.rankCafe(cafeId, 2);
    expect(myList(await loaded(), "back")[2]).toBe("osm:N1");
    await repo.rankCafe(cafeId, 0);
    expect(myList(await loaded(), "back")).toEqual(["osm:N1", ...BACK]);
    await repo.rankCafe(cafeId, 99);
    expect(myList(await loaded(), "back")).toEqual([...BACK, "osm:N1"]);
  });

  test("another coffee with the same verdict moves nothing", async () => {
    const before = await loaded();
    const { id } = rowFor(before, "demo:mabel");
    expect(await repo.addCoffee(coffee(1, { id }))).toEqual({ cafeId: id, unranked: false });
    expect(myList(await loaded(), "back")).toEqual(BACK);
  });

  test("a new verdict moves the café to the middle of the other list and closes the gap", async () => {
    const { id } = rowFor(await loaded(), "demo:tidewheel");
    expect(await repo.addCoffee(coffee(1, { id }, "once"))).toEqual({ cafeId: id, unranked: true });
    const after = await loaded();
    expect(myList(after, "back")).toEqual(BACK.slice(1));
    expect(myList(after, "once")).toEqual([
      "demo:quiet-kettle",
      "demo:tidewheel",
      "demo:odd-socks",
      "demo:blue-ledger",
    ]);
  });

  test("a retry gets the answer that was lost, without undoing a placement", async () => {
    const first = await repo.addCoffee(coffee(1, place("osm:N1")));
    await repo.rankCafe(first.cafeId, 0);
    expect(await repo.addCoffee(coffee(1, place("osm:N1")))).toEqual(first);
    expect(myList(await loaded(), "back")[0]).toBe("osm:N1");
    expect(await repo.addCoffee(coffee(1, place("osm:N1"), "fine"))).toEqual({ ...first, unranked: true });
    expect(myList(await loaded(), "fine")).toContain("osm:N1");
  });

  test("only the latest coffee decides: editing or deleting it moves the café, an older one does not", async () => {
    const before = await loaded();
    const mine = before.coffees.filter(
      ({ userId, cafeId }) => userId === before.me.id && cafeId === rowFor(before, "demo:blue-ledger").id,
    );
    const [latest, older] = mine;
    await repo.updateCoffee(need(older).id, edit("fine"));
    expect(myList(await loaded(), "once")).toContain("demo:blue-ledger");
    await repo.deleteCoffee(need(latest).id);
    expect(myList(await loaded(), "once")).toEqual(["demo:quiet-kettle", "demo:odd-socks"]);
    expect(myList(await loaded(), "fine")).toContain("demo:blue-ledger");
    await repo.updateCoffee(need(older).id, edit("back"));
    expect(myList(await loaded(), "back")).toContain("demo:blue-ledger");
    await repo.deleteCoffee(need(older).id);
    const after = await loaded();
    expect(VERDICTS.flatMap((verdict) => myList(after, verdict))).not.toContain("demo:blue-ledger");
  });

  test("duplicate rows are one café, and any of them can be used to move it", async () => {
    const before = await loaded();
    const priyas = need(before.cafes.find(({ name }) => name === "Lamplight and Rye"));
    expect((await repo.addCoffee(coffee(1, { id: priyas.id }))).unranked).toBe(false);
    const after = await loaded();
    expect(myList(after, "back")).toEqual(BACK);
    const row = after.rankings.find((ranking) => ranking.userId === after.me.id && ranking.cafeId === priyas.id);
    expect(row).toMatchObject({ verdict: "back", position: 2 });
    await repo.rankCafe(need(before.cafes.find(({ name }) => name === "Lamplight & Rye")).id, 0);
    expect(myList(await loaded(), "back")[0]).toBe("demo:lamplight");
  });

  test("refuses a café I have not been to and places that make no sense", async () => {
    const state = await loaded();
    await expect(repo.rankCafe(rowFor(state, "demo:gannet").id, 0)).rejects.toMatchObject({ code: "not-found" });
    await expect(repo.rankCafe("nope", 0)).rejects.toMatchObject({ code: "not-found" });
    for (const position of [-1, 0.5, Number.NaN]) {
      await expect(repo.rankCafe(rowFor(state, "demo:mabel").id, position)).rejects.toMatchObject({ code: "invalid" });
    }
  });

  test("any run of changes leaves complete lists without gaps", async () => {
    const refs = ["osm:N1", "osm:N2", "demo:lamplight", "demo:tidewheel", "demo:gannet"];
    const verdictArb = fc.constantFrom(...VERDICTS);
    const stepArb = fc.oneof(
      fc.record({ do: fc.constant("add" as const), ref: fc.constantFrom(...refs), verdict: verdictArb }),
      fc.record({ do: fc.constant("edit" as const), pick: fc.nat(), verdict: verdictArb }),
      fc.record({ do: fc.constant("delete" as const), pick: fc.nat() }),
      fc.record({ do: fc.constant("rank" as const), pick: fc.nat(), position: fc.nat({ max: 8 }) }),
    );
    let made = 0;
    await fc.assert(
      fc.asyncProperty(fc.array(stepArb, { maxLength: 12 }), async (steps) => {
        await repo.reset();
        for (const step of steps) {
          vi.setSystemTime(Date.now() + 60_000);
          const state = await loaded();
          const mine = state.coffees.filter(({ userId }) => userId === state.me.id);
          if (step.do === "add") await repo.addCoffee(coffee((made += 1), place(step.ref), step.verdict));
          else {
            const picked = mine[step.pick % mine.length];
            if (!picked) continue;
            if (step.do === "edit") await repo.updateCoffee(picked.id, edit(step.verdict));
            if (step.do === "delete") await repo.deleteCoffee(picked.id);
            if (step.do === "rank") await repo.rankCafe(picked.cafeId, step.position);
          }
        }
        const { me, cafes, coffees, rankings } = await loaded();
        const keys = new Map(cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
        const expected = new Map<string, Verdict>();
        for (const { userId, cafeId, verdict } of coffees) {
          const key = need(keys.get(cafeId));
          if (userId === me.id && !expected.has(key)) expected.set(key, verdict);
        }
        const mine = rankings.filter(({ userId }) => userId === me.id);
        expect(new Map(mine.map(({ cafeId, verdict }) => [need(keys.get(cafeId)), verdict]))).toEqual(expected);
        expect(mine).toHaveLength(expected.size);
        for (const verdict of VERDICTS) {
          const positions = mine.filter((row) => row.verdict === verdict).map(({ position }) => position);
          expect(positions.toSorted((a, b) => a - b)).toEqual(positions.map((_, index) => index));
        }
      }),
      { numRuns: 60 },
    );
  });
});

describe("want to try", () => {
  const keysWanted = ({ wants, cafes }: Snapshot) =>
    wants.map(({ cafeId }) => cafeKey(need(cafes.find(({ id }) => id === cafeId))));

  test("adds once per café, newest first, and removes by any row", async () => {
    const before = await loaded();
    expect(keysWanted(before)).toEqual(["demo:penny-alder", "demo:gannet"]);
    await repo.setWant(place("osm:N9"), true);
    await repo.setWant(place("osm:N9"), true);
    await repo.setWant(place("demo:gannet"), true);
    expect(keysWanted(await loaded())).toEqual(["osm:N9", "demo:penny-alder", "demo:gannet"]);
    expect((await loaded()).wants[2]).toEqual(before.wants[1]);
    await repo.setWant(place("demo:gannet"), false);
    await repo.setWant(place("demo:gannet"), false);
    expect(keysWanted(await loaded())).toEqual(["osm:N9", "demo:penny-alder"]);
  });

  test("taking one off leaves no empty café behind, but keeps one somebody logged at", async () => {
    const before = await loaded();
    await repo.setWant(place(null, "Kiosk"), true);
    expect((await loaded()).cafes).toHaveLength(before.cafes.length + 1);
    await repo.setWant({ id: rowFor(await loaded(), need((await loaded()).wants[0]).cafeId).id }, false);
    await repo.setWant({ id: rowFor(before, "demo:gannet").id }, false);
    expect((await loaded()).cafes).toEqual(before.cafes);
  });

  test("logging a coffee there takes it off, through a duplicate row too", async () => {
    await repo.addCoffee(coffee(1, place("demo:gannet")));
    expect(keysWanted(await loaded())).toEqual(["demo:penny-alder"]);
  });

  test("a mapped café outlives an unfollow, a hand-added one does not", async () => {
    const before = await loaded();
    const halfmoon = need(before.cafes.find(({ name }) => name === "Halfmoon Counter"));
    await repo.setWant({ id: halfmoon.id }, true);
    await repo.unfollow(await idOf("tomellery"));
    await repo.unfollow(await idOf("owenpugh"));
    await repo.unfollow(await idOf("islabrennan"));
    const after = await loaded();
    expect(keysWanted(after)).toEqual(["demo:penny-alder", "demo:gannet"]);
    expect(after.cafes.map(({ name }) => name)).not.toContain("Halfmoon Counter");
  });

  test("works from a stranger's public page, and not for a hidden or unknown café", async () => {
    const { cafes } = await pageOf("femilawal");
    const magpie = need(cafes.find(({ name }) => name === "Tin Magpie"));
    await repo.setWant({ id: magpie.id }, true);
    expect(keysWanted(await loaded())[0]).toBe("demo:tin-magpie");
    const saved: { cafes: { id: string; name: string }[] } = JSON.parse(need(storage.getItem(STATE_KEY)));
    const shed = need(saved.cafes.find(({ name }) => name === "Callum's shed"));
    await expect(repo.setWant({ id: shed.id }, true)).rejects.toMatchObject({ code: "not-found" });
    await expect(repo.addCoffee(coffee(1, { id: shed.id }))).rejects.toMatchObject({ code: "not-found" });
    await expect(repo.setWant({ id: "nope" }, true)).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("likes and comments", () => {
  test("like and unlike are safe to repeat", async () => {
    const { me, coffees } = await loaded();
    const { id } = need(coffees[0]);
    const mine = async () => (await loaded()).likes.filter((like) => like.coffeeId === id && like.userId === me.id);
    await repo.setLike(id, true);
    await repo.setLike(id, true);
    expect(await mine()).toHaveLength(1);
    await repo.setLike(id, false);
    await repo.setLike(id, false);
    expect(await mine()).toHaveLength(0);
    await repo.setLike("gone", false);
    await expect(repo.setLike("gone", true)).rejects.toMatchObject({ code: "not-found" });
  });

  test("a comment is trimmed, saved once, and a retry takes the newer text", async () => {
    const { me, coffees } = await loaded();
    const coffeeId = need(coffees[0]).id;
    await repo.addComment({ id: uuid(1), coffeeId, text: "  Save me a seat.  " });
    vi.setSystemTime(new Date("2026-12-30T18:00:00.000Z"));
    await repo.addComment({ id: uuid(1), coffeeId, text: "Save me two seats." });
    const comments = (await loaded()).comments.filter((comment) => comment.coffeeId === coffeeId);
    expect(comments.at(-1)).toEqual({
      id: uuid(1),
      coffeeId,
      author: me,
      text: "Save me two seats.",
      createdAt: "2026-12-30T17:00:00.000Z",
    });
    expect(comments.filter(({ id }) => id === uuid(1))).toHaveLength(1);
    const elsewhere = { id: uuid(1), coffeeId: need(coffees[1]).id, text: "Hello" };
    await expect(repo.addComment(elsewhere)).rejects.toMatchObject({ code: "invalid" });
  });

  test("refuses an empty or long comment, a bad id, and a coffee I cannot see", async () => {
    const coffeeId = need((await loaded()).coffees[0]).id;
    const stranger = need((await pageOf("femilawal")).coffees[0]).id;
    const send = (changes: object) => repo.addComment({ id: uuid(1), coffeeId, text: "Hello", ...changes });
    await expect(send({ text: "   " })).rejects.toMatchObject({ code: "invalid" });
    await expect(send({ text: "a".repeat(281) })).rejects.toMatchObject({ code: "invalid" });
    await expect(send({ id: "abc" })).rejects.toMatchObject({ code: "invalid" });
    await expect(send({ coffeeId: stranger })).rejects.toMatchObject({ code: "not-found" });
  });

  test("I can delete my own, and anyone's on my coffees, but nobody else's", async () => {
    const { comments } = await loaded();
    const withText = (text: string) => need(comments.find((comment) => comment.text === text)).id;
    const mineElsewhere = withText("Saturday?");
    const theirsOnMine = withText("Take that back.");
    const theirs = withText("I will argue with you.");
    for (const id of [mineElsewhere, mineElsewhere, theirsOnMine, theirs, "gone"]) await repo.deleteComment(id);
    const left = (await loaded()).comments.map(({ id }) => id);
    expect(left).toHaveLength(comments.length - 2);
    expect(left).toContain(theirs);
  });
});

describe("profiles and search", () => {
  test("saves a tidy profile, and refuses bad ones", async () => {
    await repo.saveProfile({ name: "  Jess H ", username: " Jess_H ", homeCity: "  ", visibility: "public" });
    expect((await loaded()).me).toMatchObject({
      name: "Jess H",
      username: "jess_h",
      homeCity: null,
      visibility: "public",
    });
    for (const changes of [
      { name: "  " },
      { name: "a".repeat(41) },
      { username: "jo" },
      { username: "jess harding" },
      { username: "a".repeat(21) },
      { homeCity: "a".repeat(61) },
    ]) {
      await expect(repo.saveProfile({ ...JESS, ...changes })).rejects.toMatchObject({ code: "invalid" });
    }
    await expect(repo.saveProfile({ ...JESS, username: "TomEllery" })).rejects.toMatchObject({
      code: "username-taken",
    });
    await repo.saveProfile(JESS);
    await repo.saveProfile(JESS);
  });

  test("search matches the start of a username or name, exact username first, and tells how we stand", async () => {
    const found = async (query: string) =>
      (await repo.searchPeople(query)).map(({ profile, relation }) => [profile.name, relation]);
    expect(await found("  @FEMI ")).toEqual([["Femi Lawal", "none"]]);
    expect(await found("tom e")).toEqual([["Tom Ellery", "following"]]);
    expect(await found("jess")).toEqual([["Jess Harding", "me"]]);
    expect(await found("ellery")).toEqual([]);
    for (const nothing of ["", " ", "@", "g", "%%", "__"]) expect(await found(nothing)).toEqual([]);
    await repo.follow(await idOf("gwenmorris"));
    expect(await found("gw")).toEqual([["Gwen Morris", "requested"]]);
    await repo.saveProfile({ ...JESS, name: "Bethan", username: "zz_top" });
    expect(await found("beth")).toEqual([
      ["Beth Rowlands", "none"],
      ["Bethan", "me"],
    ]);
    await repo.saveProfile({ ...JESS, name: "Zed", username: "beth" });
    expect((await found("beth"))[0]).toEqual(["Zed", "me"]);
  });

  test("a private stranger is a name and username, with nothing else to see", async () => {
    const page = need(await repo.loadProfile("GwenMorris"));
    expect(page).toMatchObject({ relation: "none", followers: 0, following: 1, content: { kind: "hidden" } });
    expect(page.profile.homeCity).toBeNull();
    expect((await repo.searchPeople("gwen"))[0]?.profile.homeCity).toBeNull();
    expect((await loaded()).requests[0]).toMatchObject({ name: "Grace Adeyemi", homeCity: null });
    expect(await repo.loadProfile("nobody_here")).toBeNull();
  });

  test("my own page and an approved person's show everything", async () => {
    const state = await loaded();
    for (const [username, id, relation] of [
      ["jessharding", state.me.id, "me"],
      ["tomellery", await idOf("tomellery"), "following"],
    ] as const) {
      const page = need(await repo.loadProfile(username));
      expect(page.relation).toBe(relation);
      expect(page.content).toMatchObject({
        kind: "visible",
        coffees: state.coffees.filter(({ userId }) => userId === id),
        rankings: state.rankings.filter(({ userId }) => userId === id),
      });
    }
    expect((await pageOf("tomellery")).cafes.map(({ name }) => name)).toContain("Halfmoon Counter");
  });
});

/** What nobody may learn from a public account without being approved. */
function expectPublicOnly({ cafes, coffees, rankings }: Pick<Snapshot, "cafes" | "coffees" | "rankings">, now: Date) {
  const startOfYesterday = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`) - 86_400_000;
  const mapped = new Set(cafes.filter(({ placeRef }) => placeRef !== null).map(({ id }) => id));
  for (const { hadAt, cafeId } of coffees) {
    expect(hadAt).toMatch(/T00:00:00\.000Z$/);
    expect(Date.parse(hadAt)).toBeLessThan(startOfYesterday);
    expect(mapped).toContain(cafeId);
  }
  const logged = new Set(coffees.map(({ cafeId }) => cafeId));
  for (const { cafeId } of rankings) expect(logged).toContain(cafeId);
  for (const verdict of VERDICTS) {
    const positions = rankings.filter((row) => row.verdict === verdict).map(({ position }) => position);
    expect(positions).toEqual(positions.map((_, index) => index));
  }
}

describe("public accounts", () => {
  test("strangers see no hand-added cafés, nothing recent and no times", async () => {
    const now = new Date();
    for (const username of ["callum_reid", "femilawal", "bethrowlands"]) {
      const page = await pageOf(username);
      expect(page.coffees.length).toBeGreaterThan(3);
      expectPublicOnly(page, now);
    }
    const callum = await pageOf("callum_reid");
    expect(JSON.stringify(callum)).not.toMatch(/shed|grinder/i);
    // Blue Ledger, then the shed, which leaves no gap behind it.
    expect(callum.rankings.filter(({ verdict }) => verdict === "back").map(({ position }) => position)).toEqual([
      0, 1, 2,
    ]);
    const femi = await pageOf("femilawal");
    expect(femi.coffees.map(({ note }) => note)).not.toContain("Open late, which nobody else manages.");
  });

  test("a coffee appears at midnight, a full day after its own ends", async () => {
    const notes = async () => (await pageOf("femilawal")).coffees.map(({ note }) => note);
    const recent = "Open late, which nobody else manages."; // 29 December, 18:45
    await repo.load();
    vi.setSystemTime(new Date("2026-12-30T23:59:59.999Z"));
    expect(await notes()).not.toContain(recent);
    vi.setSystemTime(new Date("2026-12-31T00:00:00.000Z"));
    expect(await notes()).toContain(recent);
  });

  test("a verdict that changed too recently is left out of the list rather than given away", async () => {
    await repo.load();
    const saved: { coffees: { note: string; verdict: string }[] } = JSON.parse(need(storage.getItem(STATE_KEY)));
    need(saved.coffees.find(({ note }) => note.startsWith("Open late"))).verdict = "once";
    storage.setItem(STATE_KEY, JSON.stringify(saved));
    const page = await pageOf("femilawal");
    const magpie = need(page.cafes.find(({ name }) => name === "Tin Magpie"));
    expect(page.coffees.some(({ cafeId }) => cafeId === magpie.id)).toBe(true);
    expect(page.rankings.some(({ cafeId }) => cafeId === magpie.id)).toBe(false);
    expectPublicOnly(page, new Date());
  });

  test("following one at once brings only the public view", async () => {
    const id = await idOf("callum_reid");
    const page = await pageOf("callum_reid");
    expect(await repo.follow(id)).toBe("following");
    expect(await repo.follow(id)).toBe("following");
    const state = await loaded();
    expect(state.following.map(({ name }) => name)).toContain("Callum Reid");
    const theirs = state.coffees.filter(({ userId }) => userId === id);
    const rankings = state.rankings.filter(({ userId }) => userId === id);
    expect(theirs).toEqual(page.coffees);
    expectPublicOnly({ cafes: state.cafes, coffees: theirs, rankings }, new Date());
    expect(state.cafes.map(({ name }) => name)).not.toContain("Callum's shed");
    const row = (await repo.leaderboard("following")).find(({ profile }) => profile.id === id);
    expect(row?.cafes).toBe(5);
    expect(await pageOf("callum_reid")).toEqual(page);
  });

  test("the sample friends are approved, so public ones are still seen in full", async () => {
    const { coffees, cafes, following } = await loaded();
    const tom = need(following.find(({ name }) => name === "Tom Ellery"));
    expect(tom.visibility).toBe("public");
    expect(cafes.map(({ name }) => name)).toContain("Halfmoon Counter");
    expect(
      coffees.filter(({ userId }) => userId === tom.id).every(({ hadAt }) => !hadAt.endsWith("T00:00:00.000Z")),
    ).toBe(true);
  });

  test("accepting an invite from someone I follow already brings the rest", async () => {
    const id = await idOf("callum_reid");
    await repo.follow(id);
    const saved: { invites: unknown[] } = JSON.parse(need(storage.getItem(STATE_KEY)));
    saved.invites.push({ code: "from-callum", inviterId: id, expiresAt: "2027-01-05T00:00:00.000Z" });
    storage.setItem(STATE_KEY, JSON.stringify(saved));
    expect(await repo.previewInvite("from-callum")).toEqual({
      status: "already-following",
      inviterName: "Callum Reid",
    });
    await repo.acceptInvite("from-callum");
    const state = await loaded();
    expect(state.following.filter((person) => person.id === id)).toHaveLength(1);
    expect(state.cafes.map(({ name }) => name)).toContain("Callum's shed");
    expect(state.coffees.find(({ userId }) => userId === id)?.hadAt).toBe("2026-12-28T07:40:00.000Z");
  });

  test("going private turns my automatic followers into requests and keeps the approved ones", async () => {
    await repo.saveProfile({ ...JESS, visibility: "public" });
    // Going public answers nobody who was already waiting.
    expect((await loaded()).requests.map(({ name }) => name)).toEqual(["Grace Adeyemi"]);
    const femi = await idOf("femilawal");
    const { me } = await loaded();
    const saved: { follows: unknown[] } = JSON.parse(need(storage.getItem(STATE_KEY)));
    saved.follows.push({ from: femi, to: me.id, state: "open" });
    storage.setItem(STATE_KEY, JSON.stringify(saved));
    expect((await loaded()).followers.map(({ id }) => id)).toContain(femi);
    await repo.saveProfile(JESS);
    const after = await loaded();
    expect(after.requests.map(({ name }) => name)).toEqual(["Femi Lawal", "Grace Adeyemi"]);
    expect(after.followers.map(({ name }) => name)).toEqual([
      "Callum Reid",
      "Isla Brennan",
      "Marcin Zielak",
      "Owen Pugh",
      "Priya Nair",
      "Tom Ellery",
    ]);
  });
});

describe("following", () => {
  test("a private account stays requested until I withdraw", async () => {
    const id = await idOf("gwenmorris");
    expect(await repo.follow(id)).toBe("requested");
    expect(await repo.follow(id)).toBe("requested");
    vi.setSystemTime(new Date("2027-02-01T09:00:00.000Z"));
    expect((await loaded()).requested.map(({ name }) => name)).toEqual(["Gwen Morris"]);
    expect(await repo.loadProfile("gwenmorris")).toMatchObject({ relation: "requested", content: { kind: "hidden" } });
    await repo.unfollow(id);
    await repo.unfollow(id);
    expect((await loaded()).requested).toEqual([]);
  });

  test("I cannot follow myself, or someone who is not there", async () => {
    await expect(repo.follow((await loaded()).me.id)).rejects.toMatchObject({ code: "invalid" });
    await expect(repo.follow("nope")).rejects.toMatchObject({ code: "not-found" });
  });

  test("accepting a request lets them follow me and not the other way round, declining removes it", async () => {
    const id = need((await loaded()).requests[0]).id;
    await repo.answerRequest(id, true);
    await repo.answerRequest(id, false);
    const accepted = await loaded();
    expect(accepted.requests).toEqual([]);
    expect(accepted.followers.map((person) => person.id)).toContain(id);
    expect(accepted.following.map((person) => person.id)).not.toContain(id);
    await repo.reset();
    await repo.answerRequest(id, false);
    const declined = await loaded();
    expect([...declined.requests, ...declined.followers].map((person) => person.id)).not.toContain(id);
  });

  test("unfollowing hides their coffees and cafés but keeps places I have logged, and my invites", async () => {
    const { cafes } = await loaded();
    const priya = await idOf("priya_nair");
    const code = await repo.createInvite();
    await repo.unfollow(priya);
    const after = await loaded();
    expect(await repo.previewInvite(code)).toEqual({ status: "own" });
    expect(after.coffees.some(({ userId }) => userId === priya)).toBe(false);
    expect(after.rankings.some(({ userId }) => userId === priya)).toBe(false);
    expect(after.cafes).toHaveLength(cafes.length - 1);
    expect(after.cafes.map(({ placeRef }) => placeRef)).toContain("demo:mabel");
    expect(after.followers.map(({ id }) => id)).toContain(priya);
  });

  test("removing a follower cancels my invites and leaves who I follow alone", async () => {
    const priya = await idOf("priya_nair");
    const code = await repo.createInvite();
    await repo.removeFollower(priya);
    await repo.removeFollower(priya);
    const after = await loaded();
    expect(await repo.previewInvite(code)).toEqual({ status: "invalid" });
    expect(after.followers.map(({ id }) => id)).not.toContain(priya);
    expect(after.following.map(({ id }) => id)).toContain(priya);
  });
});

describe("invites", () => {
  test("Nadia's previews, is accepted once, and brings everything of hers", async () => {
    expect(await repo.previewInvite(SAMPLE_INVITE_CODE)).toEqual({ status: "valid", inviterName: "Nadia Rahman" });
    await repo.acceptInvite(SAMPLE_INVITE_CODE);
    const after = await loaded();
    await repo.acceptInvite(SAMPLE_INVITE_CODE);
    expect(await loaded()).toEqual(after);
    for (const list of [after.following, after.followers]) {
      expect(list.filter(({ name }) => name === "Nadia Rahman")).toHaveLength(1);
    }
    expect(after.cafes.map(({ name }) => name)).toContain("Hatch Number Nine");
    expect(await repo.previewInvite(SAMPLE_INVITE_CODE)).toMatchObject({ status: "already-following" });
  });

  test("clears a request I had sent, and still works long after the first load", async () => {
    await repo.follow(await idOf("nadiarahman"));
    vi.setSystemTime(new Date("2027-06-01T09:00:00.000Z"));
    await repo.acceptInvite(SAMPLE_INVITE_CODE);
    expect((await loaded()).requested).toEqual([]);
  });

  test("my own is recognised until it expires, and an unknown one is invalid", async () => {
    const code = await repo.createInvite();
    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(await repo.createInvite()).not.toBe(code);
    expect(await repo.previewInvite(code)).toEqual({ status: "own" });
    await expect(repo.acceptInvite(code)).rejects.toMatchObject({ code: "invite-own" });
    vi.setSystemTime(new Date("2027-01-13T17:00:00.000Z"));
    expect(await repo.previewInvite(code)).toEqual({ status: "invalid" });
    await expect(repo.acceptInvite(code)).rejects.toMatchObject({ code: "invite-invalid" });
    await expect(repo.acceptInvite("nope")).rejects.toMatchObject({ code: "invite-invalid" });
  });
});

describe("blocking and reporting", () => {
  test("hides each person everywhere, cancels invites, and does not come undone by itself", async () => {
    const tom = await idOf("tomellery");
    const before = await loaded();
    const code = await repo.createInvite();
    await repo.block(tom);
    await repo.block(tom);
    const after = await loaded();
    expect(after.blocked.map(({ name }) => name)).toEqual(["Tom Ellery"]);
    expect(JSON.stringify({ ...after, blocked: [] })).not.toContain(tom);
    expect(await repo.previewInvite(code)).toEqual({ status: "invalid" });
    expect(await repo.searchPeople("tom")).toEqual([]);
    expect(await repo.loadProfile("tomellery")).toBeNull();
    await expect(repo.follow(tom)).rejects.toMatchObject({ code: "not-found" });
    for (const scope of ["following", "city"] as const) {
      expect((await repo.leaderboard(scope)).map(({ profile }) => profile.id)).not.toContain(tom);
    }
    await repo.unblock(tom);
    await repo.unblock(tom);
    const again = await loaded();
    expect(again.blocked).toEqual([]);
    expect([...again.following, ...again.followers].map(({ id }) => id)).not.toContain(tom);
    // On my coffees his words are gone for good. On Priya's his like was only hidden.
    const minesIds = new Set(before.coffees.filter(({ userId }) => userId === before.me.id).map(({ id }) => id));
    expect(again.comments.some(({ author, coffeeId }) => author.id === tom && minesIds.has(coffeeId))).toBe(false);
    expect(again.likes.some(({ userId, coffeeId }) => userId === tom && !minesIds.has(coffeeId))).toBe(true);
  });

  test("an invite from someone blocked is invalid", async () => {
    await repo.block(await idOf("nadiarahman"));
    expect(await repo.previewInvite(SAMPLE_INVITE_CODE)).toEqual({ status: "invalid" });
    await expect(repo.acceptInvite(SAMPLE_INVITE_CODE)).rejects.toMatchObject({ code: "invite-invalid" });
  });

  test("a waiting request goes, and I cannot block myself or nobody", async () => {
    const state = await loaded();
    await repo.block(need(state.requests[0]).id);
    expect((await loaded()).requests).toEqual([]);
    await expect(repo.block(state.me.id)).rejects.toMatchObject({ code: "invalid" });
    await expect(repo.block("nope")).rejects.toMatchObject({ code: "not-found" });
  });

  test("a report is accepted whether or not the target exists", async () => {
    await expect(repo.report()).resolves.toBeUndefined();
  });
});

describe("leaderboard", () => {
  const board = async (scope: "following" | "city") =>
    (await repo.leaderboard(scope)).map(({ place: at, profile, cafes }) => [at, profile.name, cafes]);

  test("the people I follow and me, with hand-added cafés, ties sharing a place", async () => {
    expect(await board("following")).toEqual([
      [1, "Priya Nair", 9],
      [2, "Jess Harding", 8],
      [3, "Marcin Zielak", 6],
      [3, "Owen Pugh", 6],
      [3, "Tom Ellery", 6],
      [6, "Isla Brennan", 2],
    ]);
  });

  test("my city's public accounts and me, counted as a stranger would see them", async () => {
    const expected = [
      [1, "Jess Harding", 8],
      [2, "Femi Lawal", 7],
      [3, "Marcin Zielak", 6],
      [3, "Owen Pugh", 6],
      [5, "Callum Reid", 5],
      [5, "Tom Ellery", 5],
    ];
    expect(await board("city")).toEqual(expected);
    // A coffee from today, or at a place added by hand, does not show.
    await repo.addCoffee(coffee(1, place("osm:N1")));
    await repo.addCoffee(coffee(2, place(null)));
    expect(await board("city")).toEqual(expected);
    expect((await board("following"))[0]).toEqual([1, "Jess Harding", 10]);
  });

  test("matches the city in any case, and is empty without one", async () => {
    await repo.saveProfile({ ...JESS, homeCity: " bristol " });
    expect(await board("city")).toHaveLength(6);
    await repo.saveProfile({ ...JESS, homeCity: null });
    expect(await board("city")).toEqual([]);
  });
});

test("nothing works until there is a profile, except reading an invite", async () => {
  await repo.deleteAccount();
  const calls = [
    () => repo.rankCafe("a", 0),
    () => repo.setWant(place("osm:N1"), true),
    () => repo.setLike("a", true),
    () => repo.addComment({ id: uuid(1), coffeeId: "a", text: "Hello" }),
    () => repo.deleteComment("a"),
    () => repo.searchPeople("tom"),
    () => repo.loadProfile("tomellery"),
    () => repo.leaderboard("city"),
    () => repo.follow("a"),
    () => repo.unfollow("a"),
    () => repo.answerRequest("a", true),
    () => repo.removeFollower("a"),
    () => repo.block("a"),
    () => repo.unblock("a"),
    () => repo.report(),
    () => repo.createInvite(),
    () => repo.acceptInvite(SAMPLE_INVITE_CODE),
    () => repo.exportData(),
  ];
  for (const call of calls) await expect(call()).rejects.toMatchObject({ name: "RepoError", code: "invalid" });
});
