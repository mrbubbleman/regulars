// What people outside the circle see of a public account, and what must not leak. PGlite over a stub: see
// tests/helpers/db.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  addCoffee,
  ANA,
  at,
  backdate,
  befriend,
  BEN,
  call,
  count,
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

const [OLD, OLDER, HOME, TODAY] = [numbered(1), numbered(2), numbered(3), numbered(4)] as const;
/** Coffees are public from the second midnight (UTC) after they were had. */
const startOfYesterday = () => Math.floor(Date.now() / 86_400_000) * 86_400_000 - 86_400_000;

let db: TestDb;

beforeAll(async () => {
  db = await openTestDb();
}, 60_000);
// Ana is public. Ben follows her without approval, Dev is a stranger. She has two old coffees at cafes from the map,
// an old one at home, and one today at a cafe that is new to her.
beforeEach(async () => {
  await db.reset();
  await join(db, ANA, "Ana", "public", "Leeds");
  await join(db, BEN, "Ben", "private", "Leeds");
  await join(db, DEV, "Dev", "private", "Leeds");
  const log = async (id: string, placeRef: string | null, name: string, hadAt?: string) => {
    await addCoffee(db, ANA, { id, photoPath: await upload(db, ANA, id), note: name, cafe: { placeRef, name } });
    if (hadAt) await backdate(db, id, hadAt);
  };
  await log(OLDER, "osm:N1", "Kiln Lane", "2026-01-04T07:05:00Z");
  await log(OLD, "osm:N2", "Slow Tide", "2026-01-05T08:15:30Z");
  await log(HOME, null, "Ana's kitchen", "2026-01-06T09:00:00Z");
  await db.admin("delete from private.ranking_days");
  await log(TODAY, "osm:N3", "Odd Socks");
  await call(db, BEN, "follow", ANA);
});
afterAll(() => db.close());

const ids = (value: unknown, key = "id") =>
  list(value)
    .map((row) => at(row, key))
    .sort();
const page = async (caller: string) => at(await call(db, caller, "load_profile", "ana"), "content");
/** The same public view, as a stranger opens it and as an automatic follower loads it. */
const views = async () => ({
  "stranger's page": await page(DEV),
  "follower's page": await page(BEN),
  "follower's snapshot": at(await call(db, BEN, "load"), "open"),
});
const cafeNames = (view: unknown) => ids(at(view, "cafes"), "name");
/** Ana's public ranking for a verdict, as cafe names. Fails if positions have a gap. */
const ranking = (view: unknown, verdict: string) => {
  const names = new Map(list(at(view, "cafes")).map((cafe) => [at(cafe, "id"), at(cafe, "name")]));
  const rows = list(at(view, "rankings")).filter((row) => at(row, "verdict") === verdict);
  expect(rows.map((row) => at(row, "position"))).toEqual(rows.map((_, index) => index));
  return rows.map((row) => names.get(at(row, "cafe_id")) ?? "a cafe that was not listed");
};
const photos = (caller: string, operation: "storage.object.sign_many" | "storage.object.list") =>
  db.asStorage(caller, "select name from storage.objects order by name", [], operation);

describe("the public view", () => {
  test("shows old coffees at cafes from the map, by day only", async () => {
    for (const [who, view] of Object.entries(await views())) {
      expect(ids(at(view, "coffees")), who).toEqual([OLD, OLDER].sort());
      expect(cafeNames(view), who).toEqual(["Kiln Lane", "Slow Tide"]);
      const times = list(at(view, "coffees")).map((coffee) => new Date(String(at(coffee, "had_at"))).toISOString());
      expect(times, who).toEqual(["2026-01-05T00:00:00.000Z", "2026-01-04T00:00:00.000Z"]);
    }
  });

  test("never mentions the place added by hand or today's coffee, in any form", async () => {
    for (const [who, view] of Object.entries(await views())) {
      const text = JSON.stringify(view);
      for (const secret of ["kitchen", "Odd Socks", "osm:N3", HOME, TODAY, "08:15", "07:05"]) {
        expect(text, `${secret} in ${who}`).not.toContain(secret);
      }
    }
  });

  test("ranks only the cafes shown, with no gap where one is hidden", async () => {
    expect(await count(db, `public.rankings where user_id = '${ANA}' and verdict = 'back'`)).toBe(4);
    for (const view of Object.values(await views())) {
      expect(ranking(view, "back").toSorted()).toEqual(["Kiln Lane", "Slow Tide"]);
    }
  });

  test("the approved see all of it, with times", async () => {
    await befriend(db, ANA, DEV);
    expect(ids(at(await page(DEV), "coffees"))).toEqual([OLD, OLDER, HOME, TODAY].sort());
    expect(JSON.stringify(await page(DEV))).toContain("08:15:30");
  });

  test("a private account shows nothing, and no city", async () => {
    await saveProfile(db, ANA, "Ana", "private", "Leeds");
    expect(await call(db, DEV, "load_profile", "ana")).toEqual({
      access: "hidden",
      relation: "none",
      followers: 0,
      following: 0,
      profile: { id: ANA, name: "Ana", username: "ana", visibility: "private", home_city: null },
    });
  });
});

describe("working out where someone is now", () => {
  test("a day goes public as a whole at midnight, so the moment a coffee appears says nothing", async () => {
    const shows = async (hadAt: number) => {
      await backdate(db, TODAY, new Date(hadAt).toISOString());
      return ids(at(await page(DEV), "coffees")).includes(TODAY);
    };
    expect(await shows(startOfYesterday() - 1)).toBe(true);
    expect(await shows(startOfYesterday())).toBe(false);
    // More than 24 hours old for most of the day, and still held back with the rest of yesterday.
    expect(await shows(startOfYesterday() + 1000)).toBe(false);
  });

  test("a new verdict today at a known cafe does not move it until the coffee is public", async () => {
    const before = await page(DEV);
    const id = numbered(5);
    await addCoffee(db, ANA, { id, verdict: "once", cafe: { placeRef: "osm:N1", name: "Kiln Lane" } });
    expect(await count(db, "public.rankings where verdict = 'once'")).toBe(1);
    expect(await page(DEV)).toEqual(before);
    // Placing it among the others must not show either, nor must taking the coffee back.
    const [cafe] = await db.admin("select cafe_id from public.coffees where id = $1", [OLD]);
    await call(db, ANA, "rank_cafe", cafe?.cafe_id, 9);
    expect(await page(DEV)).toEqual(before);
    await db.as(ANA, "delete from public.coffees where id = $1", [id]);
    expect(await page(DEV)).toEqual(before);
    // Two midnights later the record of the old order has been overtaken.
    await addCoffee(db, ANA, { id, verdict: "once", cafe: { placeRef: "osm:N1", name: "Kiln Lane" } });
    await backdate(db, id, "2026-01-07T10:00:00Z");
    expect(ranking(await page(DEV), "once")).toEqual(["Kiln Lane"]);
  });

  test("changes yesterday and today both stay hidden: the order is the one from before yesterday began", async () => {
    const before = ranking(await page(DEV), "back");
    // As if today's first change had been made yesterday.
    await db.admin("update private.ranking_days set day = day - 1");
    const [cafe] = await db.admin(
      "select r.cafe_id from public.rankings r join public.cafes c on c.id = r.cafe_id where c.name = $1",
      [before[0]],
    );
    await call(db, ANA, "rank_cafe", cafe?.cafe_id, 9);
    expect(await count(db, "private.ranking_days")).toBe(2);
    expect(ranking(await page(DEV), "back")).toEqual(before);
    // A record from the day before that says nothing any more.
    await db.admin("update private.ranking_days set day = day - 5");
    expect(ranking(await page(DEV), "back")).toEqual(before.toReversed());
  });

  test("a coffee deleted by its owner leaves the public view at once", async () => {
    await db.as(ANA, "delete from public.coffees where id = $1", [OLD]);
    expect(cafeNames(await page(DEV))).toEqual(["Kiln Lane"]);
    expect(ranking(await page(DEV), "back")).toEqual(["Kiln Lane"]);
  });

  test("the hidden cafe cannot be probed through adding a coffee or a want", async () => {
    const hidden = await db.admin("select cafe_id from public.coffees where id = any ($1)", [[HOME, TODAY]]);
    for (const { cafe_id: id } of [...hidden, { cafe_id: numbered(99) }]) {
      await expect(call(db, BEN, "set_want", id, null, null, null, null, null, true)).rejects.toMatchObject(
        raises("cafe-not-found"),
      );
      await expect(addCoffee(db, BEN, { id: numbered(6), cafe: { id: String(id) } })).rejects.toMatchObject(
        raises("cafe-not-found"),
      );
    }
    const [shown] = await db.admin("select cafe_id from public.coffees where id = $1", [OLD]);
    await call(db, DEV, "set_want", shown?.cafe_id, null, null, null, null, null, true);
    expect(await db.as(DEV, "select name from public.cafes")).toEqual([{ name: "Slow Tide" }]);
  });
});

describe("photos in the public view", () => {
  test("links can be made only for coffees that are shown", async () => {
    for (const caller of [BEN, DEV]) {
      expect(await photos(caller, "storage.object.sign_many")).toEqual([
        { name: photoPath(ANA, OLD) },
        { name: photoPath(ANA, OLDER) },
      ]);
    }
    expect(await photos("anon", "storage.object.sign_many")).toEqual([]);
  });

  test("files cannot be listed, which would show when each was uploaded", async () => {
    expect(await photos(DEV, "storage.object.list")).toEqual([]);
    expect(await photos(BEN, "storage.object.list")).toEqual([]);
    expect(await photos(ANA, "storage.object.list")).toHaveLength(4);
  });

  test("none once the account is private", async () => {
    await saveProfile(db, ANA, "Ana", "private", "Leeds");
    expect(await photos(DEV, "storage.object.sign_many")).toEqual([]);
  });
});

describe("likes and comments", () => {
  const refused = async (caller: string, coffee: string) => {
    const messages = [];
    for (const attempt of [
      () => call(db, caller, "set_like", coffee, true),
      () => call(db, caller, "add_comment", numbered(50), coffee, "Hello"),
    ]) {
      messages.push(
        await attempt().then(
          () => "allowed",
          (error: unknown) => at(error, "message"),
        ),
      );
    }
    return messages;
  };

  test("an automatic follower can on what they are shown, and a stranger cannot at all", async () => {
    expect(await refused(DEV, OLD)).toEqual(["coffee-not-found", "coffee-not-found"]);
    expect(await refused(BEN, OLD)).toEqual(["allowed", "allowed"]);
  });

  test("a hidden coffee answers exactly like one that does not exist", async () => {
    const missing = await refused(BEN, numbered(99));
    expect(missing).toEqual(["coffee-not-found", "coffee-not-found"]);
    expect(await refused(BEN, TODAY)).toEqual(missing);
    expect(await refused(BEN, HOME)).toEqual(missing);
  });

  test("those on hidden coffees are not shown, and comments carry only their day", async () => {
    await befriend(db, ANA, DEV);
    for (const [index, coffee] of [OLD, HOME, TODAY].entries()) {
      await call(db, DEV, "set_like", coffee, true);
      await call(db, DEV, "add_comment", numbered(60 + index), coffee, "See you in there");
    }
    await db.admin("update public.comments set created_at = '2026-01-05T08:20:00Z' where coffee_id = $1", [OLD]);
    const open = at(await call(db, BEN, "load"), "open");
    expect(at(open, "likes")).toEqual([{ coffee_id: OLD, user_id: DEV }]);
    expect(list(at(open, "comments"))).toHaveLength(1);
    expect(at(open, "comments", 0)).toMatchObject({
      coffee_id: OLD,
      text: "See you in there",
      author: { name: "Dev" },
    });
    expect(new Date(String(at(open, "comments", 0, "created_at"))).toISOString()).toBe("2026-01-05T00:00:00.000Z");
    // Dev is private: his city is not for people he has not approved.
    expect(at(open, "comments", 0, "author", "home_city")).toBeNull();
    for (const table of ["likes", "comments"]) {
      expect(await db.as(BEN, `select coffee_id from public.${table}`), table).toEqual([]);
    }
  });
});

describe("leaderboards", () => {
  const board = async (caller: string, name: "city_leaderboard" | "following_leaderboard") =>
    list(await call(db, caller, name)).map((row) => [at(row, "profile", "name"), at(row, "cafes"), at(row, "place")]);
  const visit = async (person: string, first: number, cafes: number) => {
    for (let n = first; n < first + cafes; n += 1) {
      await addCoffee(db, person, { id: numbered(n), cafe: { placeRef: `osm:N${n}`, name: `Place ${n}` } });
      await backdate(db, numbered(n), "2026-01-05T08:00:00Z");
    }
  };

  test("the city board counts by the public rules, for everyone who looks", async () => {
    for (const caller of [ANA, BEN, DEV]) expect(await board(caller, "city_leaderboard")).toEqual([["Ana", 2, 1]]);
    await befriend(db, ANA, DEV);
    expect(await board(DEV, "city_leaderboard")).toEqual([["Ana", 2, 1]]);
  });

  test("a private person is on it only for themselves", async () => {
    await visit(BEN, 100, 3);
    expect(await board(BEN, "city_leaderboard")).toEqual([
      ["Ben", 3, 1],
      ["Ana", 2, 2],
    ]);
    expect(await board(DEV, "city_leaderboard")).toEqual([["Ana", 2, 1]]);
    await befriend(db, BEN, DEV);
    expect(await board(DEV, "city_leaderboard")).toEqual([["Ana", 2, 1]]);
  });

  test("cities match whatever the case, others are left out, and no city gives nothing", async () => {
    await saveProfile(db, DEV, "Dev", "private", "lEEDS");
    expect(await board(DEV, "city_leaderboard")).toHaveLength(1);
    await saveProfile(db, DEV, "Dev", "private", "Hull");
    expect(await board(DEV, "city_leaderboard")).toEqual([]);
    await saveProfile(db, DEV, "Dev", "private", null);
    expect(await board(DEV, "city_leaderboard")).toEqual([]);
  });

  test("ties share a place and the next is skipped, and zeros are listed among people I follow", async () => {
    const others = [71, 72, 73].map(numbered);
    for (const [index, person] of others.entries()) {
      await join(db, person, `Person${index}`, "public", "Leeds");
      await call(db, DEV, "follow", person);
    }
    await visit(others[0] ?? "", 200, 2);
    await visit(others[1] ?? "", 300, 1);
    await call(db, DEV, "follow", ANA);
    const expected = [
      ["Ana", 2, 1],
      ["Person0", 2, 1],
      ["Person1", 1, 3],
    ];
    expect(await board(DEV, "city_leaderboard")).toEqual(expected);
    expect(await board(DEV, "following_leaderboard")).toEqual([...expected, ["Dev", 0, 4], ["Person2", 0, 4]]);
  });

  test("among people I follow, only the approved see today's and hand-added cafes counted", async () => {
    expect(await board(BEN, "following_leaderboard")).toEqual([
      ["Ana", 2, 1],
      ["Ben", 0, 2],
    ]);
    await befriend(db, ANA, BEN);
    expect(await board(BEN, "following_leaderboard")).toEqual([
      ["Ana", 4, 1],
      ["Ben", 0, 2],
    ]);
  });

  test("a second row or coffee for the same cafe counts once", async () => {
    await addCoffee(db, ANA, { id: numbered(80), cafe: { placeRef: "osm:N2", name: "Slow Tide" } });
    expect(await board(ANA, "following_leaderboard")).toEqual([["Ana", 4, 1]]);
  });
});

describe("search", () => {
  const search = async (caller: string, query: string | null) =>
    list(await call(db, caller, "search_people", query)).map((row) => at(row, "profile", "username"));

  beforeEach(async () => {
    await join(db, numbered(90), "Zed_Ana", "public");
    await call(db, numbered(90), "save_profile", "Anabel 50%", "zed_ana", "Hull", "private");
  });

  test("finds the start of a username or name, whatever the case, with an exact username first", async () => {
    expect(await search(DEV, "ana")).toEqual(["ana", "zed_ana"]);
    expect(await search(DEV, " @ANA ")).toEqual(["ana", "zed_ana"]);
    expect(await search(DEV, "anab")).toEqual(["zed_ana"]);
    expect(await search(DEV, "zed_")).toEqual(["zed_ana"]);
    expect(await search(DEV, "bel")).toEqual([]);
  });

  test("% and _ and \\ mean themselves", async () => {
    for (const query of ["%%", "__", "a%", "an_", "z%d", "\\\\", "%ana", "zed\\"]) {
      expect(await search(DEV, query), query).toEqual([]);
    }
    expect(await search(DEV, "anabel 50%")).toEqual(["zed_ana"]);
  });

  test("one character, nothing and spaces find nobody", async () => {
    for (const query of ["", " ", "a", "@", "@a", null]) expect(await search(DEV, query)).toEqual([]);
  });

  test("a private person's city is left out, and mine is shown to me", async () => {
    const cities = list(await call(db, DEV, "search_people", "ana")).map((row) => at(row, "profile", "home_city"));
    expect(cities).toEqual(["Leeds", null]);
    expect(await call(db, DEV, "search_people", "dev")).toMatchObject([
      { relation: "me", profile: { home_city: "Leeds" } },
    ]);
  });

  test("gives 20 at most, and stops someone harvesting accounts", async () => {
    await db.admin(
      "insert into auth.users (id) select ('e3000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 25) n",
    );
    await db.admin(
      "insert into public.profiles (id, name, username) select id, 'Crowd', 'crowd' || right(id::text, 2) from auth.users where id::text like 'e3%'",
    );
    expect(await search(DEV, "crowd")).toHaveLength(20);
    await db.admin("update private.usage set used = 300 where user_id = $1 and action = 'search'", [DEV]);
    await expect(search(DEV, "crowd")).rejects.toMatchObject(raises("too-many"));
    expect(await search(BEN, "crowd")).toHaveLength(20);
    await db.admin("update private.usage set since = now() - interval '61 minutes'");
    expect(await search(DEV, "crowd")).toHaveLength(20);
  });
});
