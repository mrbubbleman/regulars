// Following, requests, approval, visibility and blocking. PGlite over a stub: see tests/helpers/db.ts.
//
// Three kinds of follow: pending (asked), open (tapped Follow on a public account) and approved (a request the person
// accepted, or an invite). Only approved reads the tables.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  addCoffee,
  ANA,
  ANA_COFFEE,
  at,
  backdate,
  befriend,
  BEN,
  call,
  count,
  DENIED,
  DEV,
  join,
  list,
  numbered,
  openTestDb,
  photoPath,
  raises,
  saveProfile,
  upload,
  type TestDb,
} from "./helpers/db";

let db: TestDb;
const LONG_AGO = "2026-01-05T08:15:30Z";

beforeAll(async () => {
  db = await openTestDb();
}, 60_000);
// Ana is private, in Leeds, with one old coffee at a cafe from the map. Ben and Dev know nobody.
beforeEach(async () => {
  await db.reset();
  await join(db, ANA, "Ana", "private", "Leeds");
  await join(db, BEN, "Ben", "private", "Leeds");
  await join(db, DEV, "Dev", "private", "Hull");
  await addCoffee(db, ANA, {
    id: ANA_COFFEE,
    photoPath: await upload(db, ANA, ANA_COFFEE),
    cafe: { placeRef: "osm:N1", name: "Kiln Lane Coffee" },
  });
  await backdate(db, ANA_COFFEE, LONG_AGO);
});
afterAll(() => db.close());

const go = (person: string, name: string, visibility: string) => saveProfile(db, person, name, visibility, "Leeds");
const status = async (follower: string, followed: string) =>
  (
    await db.admin("select status from public.follows where follower_id = $1 and followed_id = $2", [
      follower,
      followed,
    ])
  )[0]?.status;
const people = async (caller: string, kind: string) =>
  list(at(await call(db, caller, "load"), "people", kind)).map((person) => at(person, "name"));

/** What someone gets of Ana: "tables" for everything, "public" for the public view, or "nothing". */
async function access(caller: string): Promise<string> {
  const seen = {
    table: (await db.as(caller, "select id from public.coffees where user_id = $1", [ANA])).length > 0,
    cafes: (await db.as(caller, "select id from public.cafes")).length > 0,
    rankings: (await db.as(caller, "select cafe_id from public.rankings where user_id = $1", [ANA])).length > 0,
    profile: (await db.as(caller, "select id from public.profiles where id = $1", [ANA])).length > 0,
    photo: (await db.asStorage(caller, "select id from storage.objects")).length > 0,
  };
  const snapshot = await call(db, caller, "load");
  const page = await call(db, caller, "load_profile", "ana");
  const inFull = Object.values(seen);
  if (inFull.every(Boolean)) {
    expect(at(page, "access")).toBe("full");
    expect(at(snapshot, "coffees", 0, "id")).toBe(ANA_COFFEE);
    return "tables";
  }
  expect(seen, "all or nothing").toEqual({ table: false, cafes: false, rankings: false, profile: false, photo: false });
  if (list(at(snapshot, "open", "coffees")).length > 0) {
    expect(at(page, "access")).toBe("public");
    return "public";
  }
  return "nothing";
}

describe("following", () => {
  test("a private account gets a request, which shows nothing until it is accepted", async () => {
    expect(await call(db, BEN, "follow", ANA)).toBe("requested");
    expect(await call(db, BEN, "follow", ANA)).toBe("requested");
    expect(await access(BEN)).toBe("nothing");
    expect(await people(BEN, "requested")).toEqual(["Ana"]);
    expect(await people(BEN, "following")).toEqual([]);
    expect(await people(ANA, "requests")).toEqual(["Ben"]);
    expect(await people(ANA, "followers")).toEqual([]);
    expect(await call(db, BEN, "load_profile", "ana")).toMatchObject({
      access: "hidden",
      relation: "requested",
      followers: 0,
      profile: { name: "Ana", username: "ana", home_city: null },
    });
    await expect(call(db, BEN, "set_like", ANA_COFFEE, true)).rejects.toMatchObject(raises("coffee-not-found"));

    await call(db, ANA, "answer_request", BEN, true);
    expect(await access(BEN)).toBe("tables");
    expect(await people(ANA, "followers")).toEqual(["Ben"]);
  });

  test("nobody can approve their own request", async () => {
    await call(db, BEN, "follow", ANA);
    await call(db, BEN, "answer_request", BEN, true);
    await call(db, BEN, "answer_request", ANA, true);
    await call(db, DEV, "answer_request", BEN, true);
    await expect(db.as(BEN, "update public.follows set status = 'approved'")).rejects.toMatchObject(DENIED);
    expect(await status(BEN, ANA)).toBe("pending");
    expect(await access(BEN)).toBe("nothing");
  });

  test("being followed does not show me my follower's coffees", async () => {
    await call(db, ANA, "follow", BEN);
    await call(db, BEN, "answer_request", ANA, true);
    expect(await access(BEN)).toBe("nothing");
    expect(await people(BEN, "followers")).toEqual(["Ana"]);
    // Her city is for people she approved.
    expect(at(await call(db, BEN, "load"), "people", "followers", 0, "home_city")).toBeNull();
    expect(at(await call(db, ANA, "load"), "people", "following", 0, "home_city")).toBe("Leeds");
  });

  test("a declined or withdrawn request is gone, and answering it again does nothing", async () => {
    await call(db, BEN, "follow", ANA);
    await call(db, ANA, "answer_request", BEN, false);
    await call(db, ANA, "answer_request", BEN, true);
    expect(await status(BEN, ANA)).toBeUndefined();
    await call(db, BEN, "follow", ANA);
    await call(db, BEN, "unfollow", ANA);
    await call(db, ANA, "answer_request", BEN, true);
    expect(await status(BEN, ANA)).toBeUndefined();
  });

  test("myself and missing people are refused", async () => {
    await expect(call(db, ANA, "follow", ANA)).rejects.toMatchObject(raises("follow-self"));
    await expect(call(db, ANA, "follow", numbered(1))).rejects.toMatchObject(raises("person-not-found"));
  });

  test("unfollowing and removing a follower only touch my side of it", async () => {
    await befriend(db, ANA, BEN);
    await call(db, DEV, "unfollow", ANA);
    await call(db, DEV, "remove_follower", BEN);
    expect(await count(db, "public.follows")).toBe(2);
    await call(db, BEN, "unfollow", ANA);
    expect(await access(BEN)).toBe("nothing");
    expect(await status(ANA, BEN)).toBe("approved");
  });

  test("a removed follower loses everything and cannot return by the old link", async () => {
    const code = await befriend(db, ANA, BEN);
    await call(db, ANA, "remove_follower", BEN);
    expect(await access(BEN)).toBe("nothing");
    expect(await status(ANA, BEN)).toBe("approved");
    await expect(call(db, BEN, "accept_invite", code)).rejects.toMatchObject(raises("invite-invalid"));
  });

  test("a cafe I logged at stays mine after I unfollow the person I found it through", async () => {
    await befriend(db, ANA, BEN);
    const [cafe] = await db.as(BEN, "select id from public.cafes");
    await addCoffee(db, BEN, { id: numbered(1), cafe: { id: String(cafe?.id) } });
    await call(db, BEN, "unfollow", ANA);
    expect(await db.as(BEN, "select name from public.cafes")).toEqual([{ name: "Kiln Lane Coffee" }]);
    expect(await db.as(BEN, "select id from public.coffees")).toEqual([{ id: numbered(1) }]);
  });
});

describe("an automatic follower of a public account", () => {
  beforeEach(() => go(ANA, "Ana", "public"));

  test("follows at once and gets the public view only", async () => {
    expect(await call(db, BEN, "follow", ANA)).toBe("following");
    expect(await people(BEN, "following")).toEqual(["Ana"]);
    expect(await people(ANA, "followers")).toEqual(["Ben"]);
    expect(await access(BEN)).toBe("public");
  });

  test("cannot raise their own access through any call", async () => {
    await call(db, BEN, "follow", ANA);
    const code = await call(db, BEN, "create_invite");
    await expect(call(db, BEN, "accept_invite", code)).rejects.toMatchObject(raises("invite-own"));
    await call(db, BEN, "follow", ANA);
    for (const accept of [true, false]) {
      await call(db, BEN, "answer_request", BEN, accept);
      await call(db, BEN, "answer_request", ANA, accept);
    }
    // Nor by going round the houses with their own account's visibility, a block or removing the other side.
    await go(BEN, "Ben", "public");
    await go(BEN, "Ben", "private");
    await call(db, BEN, "remove_follower", ANA);
    await call(db, BEN, "unblock", ANA);
    for (const sql of [
      "update public.follows set status = 'approved'",
      `insert into public.follows values ('${BEN}', '${ANA}', 'approved')`,
      "select * from private.public_coffees",
    ]) {
      await expect(db.as(BEN, sql), sql).rejects.toMatchObject(DENIED);
    }
    expect(await status(BEN, ANA)).toBe("open");
    expect(await access(BEN)).toBe("public");
    // Being followed back is not approval either.
    await call(db, ANA, "follow", BEN);
    await call(db, BEN, "answer_request", ANA, true);
    expect(await status(BEN, ANA)).toBe("open");
  });

  test("gets everything after accepting an invite, and the public view again after leaving and coming back", async () => {
    await call(db, BEN, "follow", ANA);
    const code = String(await call(db, ANA, "create_invite"));
    const [preview] = await db.as(BEN, "select * from public.preview_invite($1)", [code]);
    expect(preview).toEqual({ status: "valid", inviter_name: "Ana" });
    await call(db, BEN, "accept_invite", code);
    expect(await access(BEN)).toBe("tables");
    await call(db, BEN, "unfollow", ANA);
    expect(await call(db, BEN, "follow", ANA)).toBe("following");
    expect(await access(BEN)).toBe("public");
  });
});

describe("changing visibility", () => {
  test("private to public to private keeps approved people, and never upgrades automatic followers", async () => {
    await befriend(db, ANA, BEN);
    await go(ANA, "Ana", "public");
    expect(await access(BEN)).toBe("tables");
    await call(db, DEV, "follow", ANA);
    expect(await access(DEV)).toBe("public");
    await go(ANA, "Ana", "private");
    expect(await access(BEN)).toBe("tables");
    expect(await status(DEV, ANA)).toBe("pending");
    expect(await access(DEV)).toBe("nothing");
    expect(await people(ANA, "requests")).toEqual(["Dev"]);
    await go(ANA, "Ana", "public");
    expect(await status(DEV, ANA)).toBe("pending");
    expect(await status(BEN, ANA)).toBe("approved");
  });

  test("going private through the table does the same, and does not touch who I follow", async () => {
    await go(ANA, "Ana", "public");
    await go(BEN, "Ben", "public");
    await call(db, BEN, "follow", ANA);
    await call(db, ANA, "follow", BEN);
    await db.as(ANA, "update public.profiles set visibility = 'private' where id = $1", [ANA]);
    expect(await status(BEN, ANA)).toBe("pending");
    expect(await status(ANA, BEN)).toBe("open");
  });

  test("a request waiting when I go public stays mine to answer", async () => {
    await call(db, BEN, "follow", ANA);
    await go(ANA, "Ana", "public");
    expect(await people(ANA, "requests")).toEqual(["Ben"]);
    expect(await access(BEN)).toBe("nothing");
    await call(db, ANA, "answer_request", BEN, true);
    expect(await access(BEN)).toBe("tables");
  });
});

describe("blocking", () => {
  const BENS = numbered(20);
  const DEVS = numbered(30);
  // Ana, Ben and Dev all approved each other and are public, so that only the block can hide anything.
  beforeEach(async () => {
    await befriend(db, ANA, BEN);
    await befriend(db, ANA, DEV);
    await befriend(db, BEN, DEV);
    await addCoffee(db, BEN, { id: BENS, cafe: { placeRef: "osm:N2", name: "Slow Tide" } });
    await addCoffee(db, DEV, { id: DEVS, cafe: { placeRef: "osm:N3", name: "Odd Socks" } });
    await backdate(db, BENS, LONG_AGO);
    await backdate(db, DEVS, LONG_AGO);
    for (const [id, name] of [
      [ANA, "Ana"],
      [BEN, "Ben"],
      [DEV, "Dev"],
    ] as const) {
      await go(id, name, "public");
    }
  });

  /** Both directions, because who did the blocking must make no difference to what either can see. */
  const both = [
    [ANA, "ana", ANA_COFFEE, BEN, "ben"],
    [BEN, "ben", BENS, ANA, "ana"],
  ] as const;

  test("hides each from the other everywhere, whoever did it", async () => {
    for (const person of [ANA, BEN]) {
      await call(db, person, "add_comment", numbered(person === ANA ? 1 : 2), DEVS, "Good filter");
      await call(db, person, "set_like", DEVS, true);
    }
    const boards = ["city_leaderboard", "following_leaderboard"] as const;
    const everywhere = async (caller: string, name: string, person: string) => {
      const snapshot = await call(db, caller, "load");
      const onDevs = (kind: string, key: string[]) =>
        list(at(snapshot, kind)).filter((row) => at(row, "coffee_id") === DEVS && at(row, ...key) === person).length;
      return {
        search: list(await call(db, caller, "search_people", name)).length,
        page: Number((await call(db, caller, "load_profile", name)) !== null),
        table: (await db.as(caller, "select 1 from public.coffees where user_id = $1", [person])).length,
        profile: (await db.as(caller, "select 1 from public.profiles where id = $1", [person])).length,
        likes: onDevs("likes", ["user_id"]),
        comments: onDevs("comments", ["author", "id"]),
        boards: (await Promise.all(boards.map((board) => call(db, caller, board))))
          .flatMap(list)
          .filter((row) => at(row, "profile", "id") === person).length,
      };
    };
    for (const [person, name, , other] of both) {
      expect(await everywhere(other, name, person)).toEqual({
        search: 1,
        page: 1,
        table: 1,
        profile: 1,
        likes: 1,
        comments: 1,
        boards: 2,
      });
    }
    await call(db, ANA, "block", BEN);
    for (const [person, name, , other] of both) {
      expect(await everywhere(other, name, person), `${name} seen by the other`).toEqual({
        search: 0,
        page: 0,
        table: 0,
        profile: 0,
        likes: 0,
        comments: 0,
        boards: 0,
      });
    }
    // Nobody else notices.
    expect(await everywhere(DEV, "ana", ANA)).toMatchObject({ search: 1, likes: 1, comments: 1, boards: 2 });
  });

  test("the city board shows no gap where someone was hidden", async () => {
    await addCoffee(db, BEN, { id: numbered(21), cafe: { placeRef: "osm:N9", name: "Gannet" } });
    await backdate(db, numbered(21), LONG_AGO);
    const places = async (caller: string) =>
      list(await call(db, caller, "city_leaderboard")).map((row) => [at(row, "profile", "name"), at(row, "place")]);
    expect(await places(ANA)).toEqual([
      ["Ben", 1],
      ["Ana", 2],
      ["Dev", 2],
    ]);
    await call(db, BEN, "block", ANA);
    expect(await places(ANA)).toEqual([
      ["Ana", 1],
      ["Dev", 1],
    ]);
  });

  test("removes follows, likes and comments between them, and stops new ones either way", async () => {
    const code = String(await call(db, BEN, "create_invite"));
    const mine = String(await call(db, ANA, "create_invite"));
    await call(db, BEN, "set_like", ANA_COFFEE, true);
    await call(db, BEN, "add_comment", numbered(1), ANA_COFFEE, "Unkind");
    await call(db, ANA, "add_comment", numbered(2), BENS, "Reply");
    await call(db, ANA, "block", BEN);
    await call(db, ANA, "block", BEN);
    expect(await status(ANA, BEN)).toBeUndefined();
    expect(await status(BEN, ANA)).toBeUndefined();
    expect(await count(db, "public.likes")).toBe(0);
    // Dev must not go on reading what Ben wrote on Ana's coffee.
    expect(await count(db, "public.comments")).toBe(0);
    for (const [person, , coffee, other] of both) {
      await expect(call(db, other, "follow", person)).rejects.toMatchObject(raises("person-not-found"));
      await expect(call(db, other, "set_like", coffee, true)).rejects.toMatchObject(raises("coffee-not-found"));
      await expect(call(db, other, "add_comment", numbered(3), coffee, "Hello")).rejects.toMatchObject(
        raises("coffee-not-found"),
      );
    }
    for (const [caller, each] of [
      [ANA, code],
      [BEN, mine],
    ] as const) {
      const [preview] = await db.as(caller, "select * from public.preview_invite($1)", [each]);
      expect(preview).toEqual({ status: "invalid", inviter_name: null });
      await expect(call(db, caller, "accept_invite", each)).rejects.toMatchObject(raises("invite-invalid"));
    }
  });

  test("the blocked person gets the answers they would get for someone who does not exist", async () => {
    await call(db, ANA, "block", BEN);
    const answers = async (name: string, id: string) => [
      await call(db, BEN, "load_profile", name),
      await call(db, BEN, "search_people", name),
      await call(db, BEN, "follow", id).catch((error: unknown) => at(error, "message")),
      await call(db, BEN, "unfollow", id),
      await call(db, BEN, "report", "person", id, "spam"),
    ];
    expect(await answers("ana", ANA)).toEqual(await answers("nobody", numbered(99)));
    expect(at(await call(db, BEN, "load"), "people", "blocked")).toEqual([]);
  });

  test("I see who I blocked, without their city, and unblocking restores no follow", async () => {
    await call(db, ANA, "block", BEN);
    expect(at(await call(db, ANA, "load"), "people", "blocked")).toEqual([
      { id: BEN, name: "Ben", username: "ben", home_city: null, visibility: "private" },
    ]);
    await call(db, BEN, "unblock", ANA);
    expect(await call(db, BEN, "load_profile", "ana")).toBeNull();
    await call(db, ANA, "unblock", BEN);
    expect(await call(db, BEN, "load_profile", "ana")).toMatchObject({ relation: "none", access: "public" });
  });

  test("the photo goes too, and myself and missing people cannot be blocked", async () => {
    const photo = (caller: string) =>
      db.asStorage(caller, "select name from storage.objects", [], "storage.object.sign_many");
    expect(await photo(BEN)).toEqual([{ name: photoPath(ANA, ANA_COFFEE) }]);
    await call(db, ANA, "block", BEN);
    expect(await photo(BEN)).toEqual([]);
    await expect(call(db, ANA, "block", ANA)).rejects.toMatchObject(raises("block-self"));
    await expect(call(db, ANA, "block", numbered(99))).rejects.toMatchObject(raises("person-not-found"));
  });
});
