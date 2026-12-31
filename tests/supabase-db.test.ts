// SupabaseRepo against the real migration, end to end, with Supabase's servers STUBBED: see tests/helpers/db-api.ts.
// Each person has their own client, as on their own phone.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { SupabaseRepo } from "@/lib/supabase-repo";
import type { NewCafe, NewCoffee, Snapshot } from "@/lib/types";
import { ANA, backdate, BEN, CARA, count, numbered, openTestDb, photoPath, type TestDb } from "./helpers/db";
import { repoFor } from "./helpers/db-api";

let db: TestDb;
let ana: SupabaseRepo;
let ben: SupabaseRepo;
let cara: SupabaseRepo;

beforeAll(async () => {
  db = await openTestDb();
}, 60_000);
beforeEach(async () => {
  await db.reset();
  for (const id of [ANA, BEN, CARA]) await db.admin("insert into auth.users (id) values ($1)", [id]);
  [ana, ben, cara] = [repoFor(db, ANA), repoFor(db, BEN), repoFor(db, CARA)];
  await ana.saveProfile({ name: " Ana ", username: " Ana ", homeCity: " Leeds ", visibility: "private" });
  await ben.saveProfile({ name: "Ben", username: "ben", homeCity: "  ", visibility: "private" });
  await cara.saveProfile({ name: "Cara", username: "cara_c", homeCity: "Leeds", visibility: "public" });
});
afterAll(() => db.close());

const place = (n: number): NewCafe => ({
  placeRef: `osm:N${n}`,
  name: `Place ${n}`,
  address: null,
  lat: 51.5,
  lng: -0.1,
});
const coffee = (n: number, change: Partial<NewCoffee> = {}): NewCoffee => ({
  id: numbered(n),
  cafe: place(n),
  drink: "Filter",
  flavours: ["berry"],
  verdict: "back",
  note: "",
  photo: null,
  ...change,
});
const photo = () => new Blob(["jpeg"], { type: "image/jpeg" });
const load = async (repo: SupabaseRepo): Promise<Snapshot> => {
  const snapshot = await repo.load();
  if (!snapshot) throw new Error("There is no profile");
  return snapshot;
};
const names = (people: { name: string }[]) => people.map((person) => person.name);

test("a person has no snapshot until they choose a name", async () => {
  const id = numbered(500);
  await db.admin("insert into auth.users (id) values ($1)", [id]);
  const repo = repoFor(db, id);
  expect(await repo.load()).toBeNull();
  await expect(repo.follow(ANA)).rejects.toMatchObject({ code: "invalid", message: /Choose a name/ });
  await expect(
    repo.saveProfile({ name: "New", username: "ana", homeCity: null, visibility: "private" }),
  ).rejects.toMatchObject({ code: "username-taken" });
  await expect(
    repo.saveProfile({ name: "New", username: "no spaces", homeCity: null, visibility: "private" }),
  ).rejects.toMatchObject({ code: "invalid", message: /3 to 20/ });
});

test("logging, ranking and editing", async () => {
  expect((await load(ana)).me).toEqual({
    id: ANA,
    name: "Ana",
    username: "ana",
    homeCity: "Leeds",
    visibility: "private",
  });
  const first = await ana.addCoffee(coffee(1, { photo: photo(), note: " Good " }));
  const second = await ana.addCoffee(coffee(2));
  expect([first.unranked, second.unranked]).toEqual([true, true]);
  await ana.rankCafe(second.cafeId, 0);
  await ana.rankCafe(first.cafeId, 99);
  let snapshot = await load(ana);
  expect(snapshot.rankings).toEqual([
    { userId: ANA, cafeId: second.cafeId, verdict: "back", position: 0 },
    { userId: ANA, cafeId: first.cafeId, verdict: "back", position: 1 },
  ]);
  expect(snapshot.coffees.map(({ id, note, photoUrl }) => [id, note, photoUrl !== null])).toEqual([
    [numbered(2), "", false],
    [numbered(1), "Good", true],
  ]);
  await ana.updateCoffee(numbered(1), {
    drink: "Latte",
    flavours: ["nutty"],
    verdict: "fine",
    note: "",
    photo: { kind: "remove" },
  });
  await ana.deleteCoffee(numbered(2));
  await ana.deleteCoffee(numbered(2));
  snapshot = await load(ana);
  expect(snapshot.rankings).toEqual([{ userId: ANA, cafeId: first.cafeId, verdict: "fine", position: 0 }]);
  expect(snapshot.coffees).toMatchObject([{ id: numbered(1), drink: "Latte", verdict: "fine", photoUrl: null }]);
  await expect(ana.rankCafe(second.cafeId, 0)).rejects.toMatchObject({ code: "not-found" });
  await expect(ana.rankCafe(first.cafeId, 0.5)).rejects.toMatchObject({ code: "invalid" });
  await expect(ana.rankCafe(first.cafeId, -1)).rejects.toMatchObject({ code: "invalid" });
});

test("requests, invites, likes, comments and wants between two people", async () => {
  const { cafeId } = await ana.addCoffee(coffee(1));
  expect(await ben.follow(ANA)).toBe("requested");
  expect(names((await load(ana)).requests)).toEqual(["Ben"]);
  expect(names((await load(ben)).requested)).toEqual(["Ana"]);
  await ana.answerRequest(BEN, true);
  expect((await load(ben)).coffees).toHaveLength(1);
  await ben.setWant({ id: cafeId }, true);
  await ben.setLike(numbered(1), true);
  await ben.addComment({ id: numbered(9), coffeeId: numbered(1), text: " Save me a seat " });
  const bens = await load(ben);
  // His own copy of the cafe, which the app matches by place.
  expect(bens.wants).toHaveLength(1);
  expect(bens.cafes.find((cafe) => cafe.id === bens.wants[0]?.cafeId)?.placeRef).toBe("osm:N1");
  const anas = await load(ana);
  expect(anas.likes).toEqual([{ coffeeId: numbered(1), userId: BEN }]);
  expect(anas.comments).toMatchObject([{ text: "Save me a seat", author: { name: "Ben", username: "ben" } }]);
  await ana.deleteComment(numbered(9));
  expect((await load(ben)).comments).toEqual([]);

  const code = await ben.createInvite();
  expect(await cara.previewInvite(code)).toEqual({ status: "valid", inviterName: "Ben" });
  await cara.acceptInvite(code);
  expect(await cara.previewInvite(code)).toEqual({ status: "already-following", inviterName: "Ben" });
  expect(names((await load(ben)).followers)).toEqual(["Cara"]);
  await ben.removeFollower(CARA);
  await expect(cara.acceptInvite(code)).rejects.toMatchObject({ code: "invite-invalid" });
  await ana.block(BEN);
  expect(names((await load(ana)).blocked)).toEqual(["Ben"]);
  expect((await load(ben)).coffees).toEqual([]);
  await expect(ben.follow(ANA)).rejects.toMatchObject({ code: "not-found" });
  await ana.unblock(BEN);
  await ben.report({ target: { kind: "person", id: ANA }, reason: "spam" });
  expect(await count(db, "public.reports")).toBe(1);
});

describe("a public account", () => {
  beforeEach(async () => {
    await cara.addCoffee(coffee(1, { photo: photo() }));
    await cara.addCoffee(coffee(2, { cafe: { ...place(2), placeRef: null }, photo: photo() }));
    await backdate(db, numbered(1), "2026-01-05T08:15:30Z");
    await backdate(db, numbered(2), "2026-01-05T09:00:00Z");
    await cara.addCoffee(coffee(3, { photo: photo() }));
  });

  test("shows a stranger and an automatic follower the same limited page", async () => {
    const stranger = await ana.loadProfile("cara_c");
    expect(stranger).toMatchObject({ relation: "none", followers: 0, following: 0, profile: { homeCity: "Leeds" } });
    const content = stranger?.content;
    if (content?.kind !== "visible") throw new Error("The page is hidden");
    expect(content.coffees.map(({ id, hadAt }) => [id, hadAt])).toEqual([[numbered(1), "2026-01-05T00:00:00.000Z"]]);
    expect(content.coffees[0]?.photoUrl).toContain(photoPath(CARA, numbered(1)));
    expect(content.cafes.map((cafe) => cafe.name)).toEqual(["Place 1"]);
    expect(content.rankings).toMatchObject([{ verdict: "back", position: 0 }]);

    expect(await ana.follow(CARA)).toBe("following");
    const snapshot = await load(ana);
    expect(names(snapshot.following)).toEqual(["Cara"]);
    expect({ coffees: snapshot.coffees, cafes: snapshot.cafes, rankings: snapshot.rankings }).toEqual({
      coffees: content.coffees,
      cafes: content.cafes,
      rankings: content.rankings,
    });
  });

  test("a cafe from its page can be used by id", async () => {
    const page = await ana.loadProfile("cara_c");
    if (page?.content.kind !== "visible") throw new Error("The page is hidden");
    const [cafe] = page.content.cafes;
    await ana.setWant({ id: cafe?.id ?? "" }, true);
    const { cafeId } = await ana.addCoffee(coffee(50, { cafe: { id: cafe?.id ?? "" } }));
    const snapshot = await load(ana);
    expect(snapshot.wants).toEqual([]);
    expect(snapshot.cafes).toMatchObject([{ id: cafeId, placeRef: "osm:N1" }]);
  });

  test("private and missing pages, search and boards", async () => {
    expect(await cara.loadProfile("ana")).toMatchObject({ content: { kind: "hidden" }, profile: { homeCity: null } });
    expect(await cara.loadProfile("nobody")).toBeNull();
    expect(await ana.searchPeople("car")).toMatchObject([{ relation: "none", profile: { username: "cara_c" } }]);
    expect(await ana.leaderboard("city")).toMatchObject([{ profile: { name: "Cara" }, cafes: 1, place: 1 }]);
    expect(await ana.leaderboard("following")).toMatchObject([{ profile: { name: "Ana" }, cafes: 0, place: 1 }]);
  });
});

test("an export holds everything of mine and nobody else's, and deleting leaves nothing", async () => {
  await ana.addCoffee(coffee(1, { photo: photo(), verdict: "once" }));
  await ana.addCoffee(coffee(2));
  await ana.setWant(place(3), true);
  const code = await ana.createInvite();
  await ben.acceptInvite(code);
  await ben.addCoffee(coffee(4));
  await ana.addComment({ id: numbered(9), coffeeId: numbered(4), text: "Mine" });
  await ben.addComment({ id: numbered(10), coffeeId: numbered(4), text: "His" });
  const data = await ana.exportData();
  expect(data).toMatchObject({
    profile: { username: "ana" },
    following: ["ben"],
    followers: ["ben"],
    rankings: [
      { cafe: { placeRef: "osm:N2" }, verdict: "back", position: 0 },
      { cafe: { placeRef: "osm:N1" }, verdict: "once", position: 0 },
    ],
    wants: [{ cafe: place(3) }],
    comments: [{ text: "Mine" }],
    coffees: [{ id: numbered(2) }, { id: numbered(1), cafe: place(1) }],
  });
  expect(data.coffees).toHaveLength(2);
  expect(data.coffees[1]).not.toHaveProperty("userId");

  await ana.deleteAccount();
  expect(await count(db, `auth.users where id = '${ANA}'`)).toBe(0);
  expect(await count(db, `storage.objects where starts_with(name, '${ANA}')`)).toBe(0);
  expect(names((await load(ben)).following)).toEqual([]);
});
