import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { SAMPLE_INVITE_CODE } from "@/lib/demo-data";
import { DemoRepo } from "@/lib/demo-repo";
import { suggestions } from "@/lib/taste";
import type { CoffeeEdit, NewCafe, NewCoffee, ProfileEdit, Snapshot } from "@/lib/types";
import { FakeStorage } from "./helpers/fake-storage";

const STATE_KEY = "regulars:demo:v2";
const ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const TIDEWHEEL = "demo:tidewheel";
const PLACE: NewCafe = { placeRef: "osm:N42", name: "Corner Hatch", address: null, lat: 51.45, lng: -2.59 };

const jpeg = (size: number, fill = 7) => new Blob([new Uint8Array(size).fill(fill)], { type: "image/jpeg" });

function draft(changes: Partial<NewCoffee> = {}): NewCoffee {
  return {
    id: ID,
    cafe: PLACE,
    drink: "Filter",
    flavours: ["berry", "citrus"],
    verdict: "back",
    note: "Bright",
    photo: null,
    ...changes,
  };
}

function edit(changes: Partial<CoffeeEdit> = {}): CoffeeEdit {
  return { drink: "Latte", flavours: ["creamy"], verdict: "once", note: "", photo: { kind: "keep" }, ...changes };
}

const SAM: ProfileEdit = { name: "Sam", username: "sam_okafor", homeCity: null, visibility: "private" };

let storage: FakeStorage;
let repo: DemoRepo;

async function loaded(from = repo): Promise<Snapshot> {
  const snapshot = await from.load();
  if (!snapshot) throw new Error("Expected a snapshot");
  return snapshot;
}

const findCoffee = async (id: string) => (await loaded()).coffees.find((coffee) => coffee.id === id);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T17:00:00.000Z") });
  storage = new FakeStorage();
  repo = new DemoRepo(storage);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("loading", () => {
  test("starts with the sample data, newest first, without leaking who added a café", async () => {
    const { me, following, cafes, coffees } = await loaded();
    expect(me.name).toBe("Jess Harding");
    expect(following).toHaveLength(5);
    expect(coffees.map(({ hadAt }) => hadAt)).toEqual(
      coffees
        .map(({ hadAt }) => hadAt)
        .toSorted()
        .toReversed(),
    );
    expect(Object.keys(cafes[0] ?? {}).toSorted()).toEqual(["address", "id", "lat", "lng", "name", "placeRef"]);
  });

  test("dates are fixed at the first load, not moved on every visit", async () => {
    const first = await loaded();
    vi.setSystemTime(new Date("2027-01-20T09:00:00.000Z"));
    expect(await loaded(new DemoRepo(storage))).toEqual(first);
    await repo.reset();
    expect((await loaded()).coffees[0]?.hadAt).toMatch(/^2027-01-19/);
  });

  test("what callers do to a result never reaches storage", async () => {
    const before = await loaded();
    const mine = await loaded();
    mine.me.name = "Changed";
    mine.following.pop();
    mine.coffees[0]?.flavours.push("smoky");
    expect(await loaded()).toEqual(before);

    const input = draft();
    await repo.addCoffee(input);
    input.flavours.push("smoky");
    expect((await findCoffee(ID))?.flavours).toEqual(["berry", "citrus"]);
  });
});

describe("adding a coffee", () => {
  test("saves it at a new café and survives a reload", async () => {
    const { cafeId } = await repo.addCoffee(draft({ note: "  Bright  " }));
    const { me, cafes, coffees } = await loaded(new DemoRepo(storage));
    expect(cafes.find(({ id }) => id === cafeId)).toEqual({ id: cafeId, ...PLACE });
    expect(coffees[0]).toEqual({
      id: ID,
      userId: me.id,
      cafeId,
      drink: "Filter",
      flavours: ["berry", "citrus"],
      verdict: "back",
      note: "Bright",
      photoUrl: null,
      hadAt: "2026-12-30T17:00:00.000Z",
    });
  });

  test("a retry with the same id stores one coffee and one café, even at the same moment", async () => {
    const before = await loaded();
    const byHand = draft({ cafe: { ...PLACE, placeRef: null }, photo: jpeg(100) });
    const [first, second] = await Promise.all([repo.addCoffee(byHand), repo.addCoffee(byHand)]);
    const third = await repo.addCoffee({ ...byHand, id: ID.toUpperCase(), note: "Again" });
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    const after = await loaded();
    expect(after.coffees).toHaveLength(before.coffees.length + 1);
    expect(after.cafes).toHaveLength(before.cafes.length + 1);
  });

  test("a retry takes newer details, but cannot move the coffee to another café", async () => {
    await repo.addCoffee(draft({ photo: jpeg(10) }));
    vi.setSystemTime(new Date("2026-12-31T17:00:00.000Z"));
    await repo.addCoffee(draft({ note: "Better cold", verdict: "once" }));
    const saved = await findCoffee(ID);
    expect(saved).toMatchObject({
      note: "Better cold",
      verdict: "once",
      photoUrl: null,
      hadAt: "2026-12-30T17:00:00.000Z",
    });
    const elsewhere = draft({ cafe: { ...PLACE, placeRef: "osm:N43" } });
    await expect(repo.addCoffee(elsewhere)).rejects.toMatchObject({ code: "invalid" });
    const theirs = (await loaded()).coffees.find(({ userId }) => userId !== saved?.userId);
    if (!theirs) throw new Error("Sample coffee is missing");
    const forged = draft({ id: theirs.id, cafe: { id: theirs.cafeId } });
    await expect(repo.addCoffee(forged)).rejects.toMatchObject({ code: "invalid" });
    expect(await findCoffee(ID)).toEqual(saved);
    expect(await findCoffee(theirs.id)).toEqual(theirs);
  });

  test("two different coffees saved at once are both kept", async () => {
    await Promise.all([
      repo.addCoffee(draft({ photo: jpeg(100) })),
      repo.addCoffee(draft({ id: OTHER_ID, photo: jpeg(50_000) })),
    ]);
    const ids = (await loaded()).coffees.map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining([ID, OTHER_ID]));
  });

  test("reuses my row for a place, but not a friend's", async () => {
    const { me, cafes } = await loaded();
    const mine = cafes.find(({ placeRef }) => placeRef === TIDEWHEEL);
    const theirs = cafes.find(({ placeRef }) => placeRef === "demo:gannet");
    if (!mine || !theirs) throw new Error("Sample cafés are missing");
    expect(await repo.addCoffee(draft({ cafe: { ...PLACE, placeRef: TIDEWHEEL } }))).toMatchObject({ cafeId: mine.id });
    const added = await repo.addCoffee(draft({ id: OTHER_ID, cafe: { ...PLACE, placeRef: "demo:gannet" } }));
    expect(added.cafeId).not.toBe(theirs.id);
    const after = await loaded();
    expect(suggestions(after).map(({ group }) => group.key)).not.toContain("demo:gannet");
    expect(after.me).toEqual(me);
  });

  test("can log at a friend's café by id, but not at one that is not there", async () => {
    const theirs = (await loaded()).cafes.find(({ placeRef }) => placeRef === "demo:gannet");
    if (!theirs) throw new Error("Sample café is missing");
    expect(await repo.addCoffee(draft({ cafe: { id: theirs.id } }))).toMatchObject({ cafeId: theirs.id });
    await expect(repo.addCoffee(draft({ id: OTHER_ID, cafe: { id: "nope" } }))).rejects.toMatchObject({
      name: "RepoError",
      code: "not-found",
    });
  });

  test.each<[string, Partial<NewCoffee>]>([
    ["an id that is not a uuid", { id: "abc" }],
    ["no flavours", { flavours: [] }],
    ["five flavours", { flavours: ["berry", "citrus", "nutty", "smoky", "floral"] }],
    ["a repeated flavour", { flavours: ["berry", "berry"] }],
    ["a long note", { note: "a".repeat(281) }],
    ["a blank café name", { cafe: { ...PLACE, name: "  " } }],
    ["a long café name", { cafe: { ...PLACE, name: "a".repeat(81) } }],
    ["an impossible latitude", { cafe: { ...PLACE, lat: 91 } }],
    ["a missing longitude", { cafe: { ...PLACE, lng: Number.NaN } }],
    ["a photo that is not a JPEG", { photo: new Blob(["<svg/>"], { type: "image/svg+xml" }) }],
    ["an empty photo", { photo: jpeg(0) }],
  ])("refuses %s and stores nothing", async (_, changes) => {
    await repo.load();
    const before = storage.dump();
    await expect(repo.addCoffee(draft(changes))).rejects.toMatchObject({ name: "RepoError", code: "invalid" });
    expect(storage.dump()).toEqual(before);
  });

  test("counts characters the way people do", async () => {
    await repo.addCoffee(draft({ note: "\u{1F950}".repeat(280) }));
    expect((await findCoffee(ID))?.note).toHaveLength(560);
  });
});

describe("photos", () => {
  test("come back byte for byte, and can be replaced, kept and removed", async () => {
    await repo.addCoffee(draft({ photo: jpeg(700_001) }));
    const first = (await findCoffee(ID))?.photoUrl;
    expect(Buffer.from(first?.split(",")[1] ?? "", "base64")).toEqual(Buffer.alloc(700_001, 7));

    await repo.updateCoffee(ID, edit());
    expect((await findCoffee(ID))?.photoUrl).toBe(first);
    await repo.updateCoffee(ID, edit({ photo: { kind: "replace", photo: jpeg(10, 9) } }));
    expect((await findCoffee(ID))?.photoUrl).toBe(`data:image/jpeg;base64,${Buffer.alloc(10, 9).toString("base64")}`);
    await repo.updateCoffee(ID, edit({ photo: { kind: "remove" } }));
    expect((await findCoffee(ID))?.photoUrl).toBeNull();
    expect(storage.length).toBe(1);
  });

  test("a photo of several megabytes can be read back", async () => {
    await repo.addCoffee(draft({ photo: jpeg(3_600_000) }));
    expect((await findCoffee(ID))?.photoUrl?.length).toBeGreaterThan(4_800_000);
  });

  test("a full store refuses the photo, keeps everything else, and still takes the coffee without it", async () => {
    await repo.addCoffee(draft({ photo: jpeg(2_000_000) }));
    const before = storage.dump();
    const second = draft({ id: OTHER_ID, photo: jpeg(2_000_000) });
    await expect(repo.addCoffee(second)).rejects.toMatchObject({ name: "RepoError", code: "storage-full" });
    await expect(
      repo.updateCoffee(ID, edit({ photo: { kind: "replace", photo: jpeg(3_900_000) } })),
    ).rejects.toMatchObject({ code: "storage-full" });
    expect(storage.dump()).toEqual(before);
    await repo.addCoffee({ ...second, photo: null });
    expect(await findCoffee(OTHER_ID)).toBeDefined();
  });

  test("if the photo fits but the coffee does not, neither is kept", async () => {
    await repo.addCoffee(draft({ photo: jpeg(300) }));
    const before = storage.dump();
    const photo = jpeg(300);
    const key = `${STATE_KEY}:photo:${OTHER_ID}`;
    storage.setLimit(storage.used + key.length + "data:image/jpeg;base64,".length + 400 + 10);
    await expect(repo.addCoffee(draft({ id: OTHER_ID, photo }))).rejects.toMatchObject({ code: "storage-full" });
    expect(storage.dump()).toEqual(before);

    storage.setLimit(storage.used + 10);
    const longer = edit({ note: "a".repeat(200), photo: { kind: "replace", photo: jpeg(300, 9) } });
    await expect(repo.updateCoffee(ID, longer)).rejects.toMatchObject({ code: "storage-full" });
    expect(storage.dump()).toEqual(before);
  });

  test("deleting a coffee frees its photo", async () => {
    await repo.load();
    const empty = storage.used;
    await repo.addCoffee(draft({ photo: jpeg(1000) }));
    await repo.deleteCoffee(ID);
    await repo.deleteCoffee(ID);
    expect(await findCoffee(ID)).toBeUndefined();
    expect(storage.length).toBe(1);
    expect(storage.used).toBeLessThan(empty + 300);
  });

  test("a damaged photo is left out rather than passed to the page", async () => {
    await repo.addCoffee(draft({ photo: jpeg(10) }));
    storage.setItem(`${STATE_KEY}:photo:${ID}`, "javascript:alert(1)");
    expect((await findCoffee(ID))?.photoUrl).toBeNull();
  });
});

describe("editing and deleting", () => {
  test("changes the details and leaves the café and date alone", async () => {
    const { cafeId } = await repo.addCoffee(draft());
    vi.setSystemTime(new Date("2026-12-31T17:00:00.000Z"));
    await repo.updateCoffee(ID, edit({ note: "Second thoughts" }));
    expect(await findCoffee(ID)).toMatchObject({
      cafeId,
      drink: "Latte",
      flavours: ["creamy"],
      verdict: "once",
      note: "Second thoughts",
      hadAt: "2026-12-30T17:00:00.000Z",
    });
  });

  test("a friend's coffee cannot be changed or deleted", async () => {
    const before = await loaded();
    const theirs = before.coffees.find(({ userId }) => userId !== before.me.id);
    if (!theirs) throw new Error("Sample coffee is missing");
    await expect(repo.updateCoffee(theirs.id, edit())).rejects.toMatchObject({ code: "not-found" });
    await repo.deleteCoffee(theirs.id);
    expect(await loaded()).toEqual(before);
  });
});

describe("export, delete and reset", () => {
  test("exports everything of mine and no more of others than their usernames", async () => {
    await repo.addCoffee(draft({ photo: jpeg(10) }));
    const { me, coffees, comments, wants } = await loaded();
    const exported = await repo.exportData();
    expect(exported.exportedAt).toBe("2026-12-30T17:00:00.000Z");
    expect(exported.profile).toEqual(me);
    expect(exported.following).toEqual(["islabrennan", "marcin_z", "owenpugh", "priya_nair", "tomellery"]);
    expect(exported.followers).toContain("callum_reid");
    expect(exported.followers).not.toContain("grace_adeyemi");
    expect(exported.coffees).toHaveLength(coffees.filter(({ userId }) => userId === me.id).length);
    expect(exported.coffees[0]).toMatchObject({ id: ID, cafe: PLACE });
    expect(exported.coffees[0]?.photoUrl).toMatch(/^data:image\/jpeg/);
    expect(exported.coffees[0]).not.toHaveProperty("userId");
    expect(Object.keys(exported.coffees[0]?.cafe ?? {}).toSorted()).toEqual([
      "address",
      "lat",
      "lng",
      "name",
      "placeRef",
    ]);
    expect(exported.rankings.map(({ verdict, position }) => `${verdict} ${position}`)).toEqual([
      "back 0",
      "back 1",
      "back 2",
      "back 3",
      "back 4",
      "fine 0",
      "once 0",
      "once 1",
      "once 2",
    ]);
    expect(exported.rankings[0]?.cafe.name).toBe("Tidewheel");
    expect(exported.wants.map(({ addedAt }) => addedAt)).toEqual(wants.map(({ addedAt }) => addedAt));
    expect(exported.comments).toEqual(
      comments.filter(({ author }) => author.id === me.id).map(({ text, createdAt }) => ({ text, createdAt })),
    );
  });

  test("deleting the account removes everything of mine, and the samples do not come back", async () => {
    await repo.addCoffee(draft({ photo: jpeg(1000) }));
    const { me } = await loaded();
    await repo.deleteAccount();
    expect(storage.length).toBe(1);
    expect(JSON.stringify(storage.dump())).not.toMatch(new RegExp(`${me.id}|Corner Hatch|Same as ever`));
    const reopened = new DemoRepo(storage);
    expect(await reopened.load()).toBeNull();
    await expect(reopened.addCoffee(draft())).rejects.toMatchObject({ code: "invalid" });
    expect(await reopened.previewInvite(SAMPLE_INVITE_CODE)).toMatchObject({ status: "valid" });
    await reopened.saveProfile(SAM);
    const fresh = await loaded(reopened);
    expect(fresh).toMatchObject({ me: SAM, following: [], followers: [], cafes: [], coffees: [], rankings: [] });
    expect(fresh).toMatchObject({ wants: [], blocked: [], requests: [], likes: [], comments: [] });
    expect(fresh.me.id).not.toBe(me.id);
    await reopened.acceptInvite(SAMPLE_INVITE_CODE);
    expect(suggestions(await loaded(reopened)).length).toBeGreaterThan(0);
  });

  test("reset puts the samples back, even when storage was full", async () => {
    const before = await loaded();
    await repo.deleteAccount();
    await repo.saveProfile(SAM);
    await repo.addCoffee(draft({ photo: jpeg(1_000_000) }));
    storage.setLimit(storage.used);
    await repo.reset();
    expect(await loaded()).toEqual(before);
    expect(storage.length).toBe(1);
  });
});

describe("damaged or blocked storage", () => {
  test.each([
    "",
    "{",
    "null",
    "[]",
    "{}",
    '{"version":1,"myId":null}',
    '{"version":2}',
    '{"version":2,"myId":"nobody"}',
  ])("starts again when the saved state is %j", async (json) => {
    storage.setItem(STATE_KEY, json);
    expect((await loaded()).me.name).toBe("Jess Harding");
  });

  test("one bad entry does not cost the rest", async () => {
    await repo.addCoffee(draft());
    const saved: {
      coffees: Record<string, unknown>[];
      cafes: unknown[];
      rankings: unknown[];
      likes: unknown[];
      comments: unknown[];
    } = JSON.parse(storage.getItem(STATE_KEY) ?? "");
    const total = saved.coffees.length;
    const [first, second, third] = saved.coffees;
    if (!first || !second || !third) throw new Error("Sample coffees are missing");
    first.flavours = ["petrol"];
    second.cafeId = "gone";
    third.userId = "stranger";
    saved.cafes.push({ name: "No id" });
    saved.rankings.push({ userId: "stranger", cafeId: "gone", verdict: "back", position: 0 }, 7);
    saved.likes.push({ coffeeId: "gone", userId: "stranger" });
    saved.comments.push({ id: "x", coffeeId: ID, authorId: "stranger", text: "Hello", createdAt: "2026-01-01" });
    storage.setItem(STATE_KEY, JSON.stringify(saved));
    const state = await loaded();
    expect(state.coffees.some(({ id }) => id === ID)).toBe(true);
    for (const { id } of [first, second, third]) expect(state.coffees.some((coffee) => coffee.id === id)).toBe(false);
    // The likes and comments that pointed at them go too, and rankings close up.
    const ids = new Set(state.coffees.map(({ id }) => id));
    expect(state.comments.every(({ coffeeId }) => ids.has(coffeeId))).toBe(true);
    expect(state.likes.every(({ coffeeId }) => ids.has(coffeeId))).toBe(true);
    expect(total).toBeGreaterThan(3);
  });

  test("says so when the browser blocks storage", async () => {
    vi.spyOn(storage, "getItem").mockImplementation(() => {
      throw new DOMException("Denied", "SecurityError");
    });
    await expect(repo.load()).rejects.toMatchObject({ name: "RepoError", code: "unavailable" });
  });

  test("says so when there is no room to begin", async () => {
    storage.setLimit(100);
    await expect(repo.load()).rejects.toMatchObject({ name: "RepoError", code: "storage-full" });
  });

  test("version 1 is cleared away, photos included, and other sites' keys are left alone", async () => {
    storage.setItem("regulars:demo:v1", '{"version":1,"startedAt":"2026-12-01","me":{"id":"a","name":"Jess"}}');
    storage.setItem(`regulars:demo:v1:photo:${ID}`, "data:image/jpeg;base64,AAAA".padEnd(4_900_000, "A"));
    storage.setItem("regulars:draft", "kept");
    expect((await loaded()).me.name).toBe("Jess Harding");
    expect(Object.keys(storage.dump()).toSorted()).toEqual([STATE_KEY, "regulars:draft"]);
  });
});
