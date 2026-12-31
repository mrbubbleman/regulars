// Want to try, likes, comments and reports. PGlite over a stub: see tests/helpers/db.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  addCoffee,
  ANA,
  ANA_COFFEE,
  at,
  BEN,
  BEN_COFFEE,
  call,
  CARA,
  CARA_COFFEE,
  count,
  DEV,
  list,
  NEW_COFFEE,
  numbered,
  openTestDb,
  raises,
  seed,
  type TestDb,
} from "./helpers/db";

let db: TestDb;
let anaCafe: string;
let benCafe: string;

beforeAll(async () => {
  db = await openTestDb();
}, 60_000);
beforeEach(async () => {
  await db.reset();
  ({ anaCafe, benCafe } = await seed(db));
});
afterAll(() => db.close());

describe("Want to try", () => {
  const want = (caller: string, cafe: string | { ref: string | null; name: string }, wanted = true) =>
    typeof cafe === "string"
      ? call(db, caller, "set_want", cafe, null, null, null, null, null, wanted)
      : call(db, caller, "set_want", null, cafe.ref, cafe.name, null, 51.5, -0.1, wanted);
  const wanted = async (caller: string) => {
    const snapshot = await call(db, caller, "load");
    const names = new Map(list(at(snapshot, "cafes")).map((cafe) => [at(cafe, "id"), at(cafe, "name")]));
    return list(at(snapshot, "wants")).map((row) => names.get(at(row, "cafe_id")));
  };

  test("adding twice keeps the first date, by id or by place", async () => {
    await want(ANA, benCafe);
    const [before] = await db.admin("select cafe_id, added_at::text from public.wants");
    await want(ANA, benCafe);
    await want(ANA, { ref: "osm:N100", name: "Kiln Lane Coffee" });
    expect(await db.admin("select cafe_id, added_at::text from public.wants")).toEqual([before]);
    expect(await wanted(ANA)).toEqual(["Kiln Lane Coffee"]);
    expect(await wanted(BEN)).toEqual([]);
  });

  test("a place added by hand twice is one place", async () => {
    await want(ANA, { ref: null, name: "Bench" });
    await want(ANA, { ref: null, name: "Bench" });
    expect(await count(db, "public.cafes where name = 'Bench'")).toBe(1);
  });

  test("a cafe from the map stays after I unfollow who showed me it, and one added by hand does not", async () => {
    await want(BEN, anaCafe);
    await want(ANA, benCafe);
    expect(await wanted(BEN)).toEqual(["Ana's kitchen"]);
    await call(db, BEN, "unfollow", ANA);
    await call(db, ANA, "unfollow", BEN);
    expect(await wanted(BEN)).toEqual([]);
    expect(await wanted(ANA)).toEqual(["Kiln Lane Coffee"]);
  });

  test("taking it off works with any row, leaves no empty cafe, and is harmless again", async () => {
    await want(ANA, benCafe);
    const before = Number(await count(db, "public.cafes"));
    await want(ANA, benCafe, false);
    await want(ANA, benCafe, false);
    await want(ANA, { ref: "osm:N555", name: "Never added" }, false);
    expect(await wanted(ANA)).toEqual([]);
    expect(await count(db, "public.cafes")).toBe(before - 1);
    expect(await count(db, `public.cafes where id = '${benCafe}'`)).toBe(1);
  });

  test("logging a coffee there takes it off, and keeps the cafe", async () => {
    await want(ANA, { ref: "osm:N100", name: "Kiln Lane Coffee" });
    await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: { id: benCafe } });
    expect(await wanted(ANA)).toEqual([]);
    expect(await count(db, `public.coffees where id = '${NEW_COFFEE}'`)).toBe(1);
  });

  test("a cafe I cannot see is refused like one that does not exist", async () => {
    for (const cafe of [benCafe, numbered(99)]) {
      await expect(want(DEV, cafe)).rejects.toMatchObject(raises("cafe-not-found"));
    }
  });
});

describe("likes and comments", () => {
  const comment = (caller: string, id: string, coffee: string, text = "Lovely") =>
    call(db, caller, "add_comment", id, coffee, text);
  const texts = async (caller: string) =>
    list(at(await call(db, caller, "load"), "comments")).map((row) => at(row, "text"));

  test("on my own and on coffees of people who approved me, and nobody else's", async () => {
    for (const coffee of [ANA_COFFEE, BEN_COFFEE]) {
      await call(db, ANA, "set_like", coffee, true);
      await call(db, ANA, "set_like", coffee, true);
    }
    expect(await count(db, "public.likes")).toBe(2);
    for (const [caller, coffee] of [
      [ANA, CARA_COFFEE],
      [DEV, ANA_COFFEE],
      [ANA, numbered(99)],
    ] as const) {
      await expect(call(db, caller, "set_like", coffee, true)).rejects.toMatchObject(raises("coffee-not-found"));
      await expect(comment(caller, numbered(1), coffee)).rejects.toMatchObject(raises("coffee-not-found"));
    }
  });

  test("I can take back only my own like", async () => {
    await call(db, BEN, "set_like", ANA_COFFEE, true);
    await call(db, ANA, "set_like", ANA_COFFEE, false);
    await call(db, DEV, "set_like", ANA_COFFEE, false);
    expect(await count(db, "public.likes")).toBe(1);
    await call(db, BEN, "set_like", ANA_COFFEE, false);
    expect(await count(db, "public.likes")).toBe(0);
  });

  test("comments arrive oldest first, with an author I may know little about", async () => {
    await comment(CARA, numbered(2), BEN_COFFEE, "First");
    await comment(BEN, numbered(1), BEN_COFFEE, "Second");
    expect(await texts(ANA)).toEqual(["First", "Second"]);
    expect(await texts(DEV)).toEqual([]);
    expect(at(await call(db, ANA, "load"), "comments", 0, "author")).toEqual({
      id: CARA,
      name: "Cara",
      username: "cara",
      visibility: "private",
      home_city: null,
    });
  });

  test("a retry takes the newer text and keeps the date, and the id works for nothing else", async () => {
    await comment(ANA, numbered(1), BEN_COFFEE, "Frist");
    const [before] = await db.admin("select created_at::text from public.comments");
    await comment(ANA, numbered(1), BEN_COFFEE, "First");
    expect(await db.admin("select text, created_at::text from public.comments")).toEqual([
      { text: "First", ...before },
    ]);
    await expect(comment(ANA, numbered(1), ANA_COFFEE)).rejects.toMatchObject(raises("comment-elsewhere"));
    await expect(comment(BEN, numbered(1), BEN_COFFEE, "Mine now")).rejects.toMatchObject(raises("comment-elsewhere"));
    expect(await texts(BEN)).toEqual(["First"]);
  });

  test.each(["", " ", " spaced", "x".repeat(281)])("the text %j is refused", async (text) => {
    await expect(comment(ANA, numbered(1), ANA_COFFEE, text)).rejects.toMatchObject({ code: "23514" });
  });

  test("I can delete my own and anyone's on my coffee, and nobody else can", async () => {
    await comment(ANA, numbered(1), BEN_COFFEE);
    await comment(CARA, numbered(2), BEN_COFFEE);
    for (const caller of [CARA, DEV]) await call(db, caller, "delete_comment", numbered(1));
    expect(await count(db, "public.comments")).toBe(2);
    await call(db, ANA, "delete_comment", numbered(1));
    await call(db, BEN, "delete_comment", numbered(2));
    await call(db, BEN, "delete_comment", numbered(2));
    expect(await count(db, "public.comments")).toBe(0);
  });

  test("my export has all my comments, even where I can no longer look", async () => {
    await comment(ANA, numbered(1), BEN_COFFEE, "Mine");
    await comment(BEN, numbered(2), BEN_COFFEE, "His");
    await call(db, ANA, "unfollow", BEN);
    expect(await texts(ANA)).toEqual([]);
    expect(await call(db, ANA, "my_comments")).toMatchObject([{ text: "Mine" }]);
  });

  test("a flood of comments is stopped", async () => {
    await comment(ANA, numbered(1), ANA_COFFEE);
    await db.admin("update private.usage set used = 100 where action = 'comment'");
    await expect(comment(ANA, numbered(2), ANA_COFFEE)).rejects.toMatchObject(raises("too-many"));
    await comment(BEN, numbered(3), ANA_COFFEE);
  });
});

describe("reports", () => {
  const report = (caller: string, kind: string, id: string, reason = "unkind") =>
    call(db, caller, "report", kind, id, reason);

  test("are stored once each, with who they are about", async () => {
    await call(db, BEN, "add_comment", numbered(1), ANA_COFFEE, "Unkind");
    await report(ANA, "comment", numbered(1));
    await report(ANA, "comment", numbered(1), "spam");
    await report(ANA, "coffee", BEN_COFFEE);
    await report(ANA, "person", BEN);
    expect(await db.admin("select target_kind, subject_id, reason from public.reports order by target_kind")).toEqual(
      ["coffee", "comment", "person"].map((kind) => ({ target_kind: kind, subject_id: BEN, reason: "unkind" })),
    );
  });

  test("give no sign of whether the target exists, and store nothing if it does not", async () => {
    for (const kind of ["person", "coffee", "comment"]) await report(DEV, kind, numbered(99));
    expect(await count(db, "public.reports")).toBe(0);
  });

  test("still work on someone who has blocked me", async () => {
    await call(db, BEN, "block", ANA);
    await report(ANA, "person", BEN);
    expect(await count(db, "public.reports")).toBe(1);
  });

  test("one person can send 20 a day", async () => {
    for (let n = 0; n < 20; n += 1) await report(ANA, "person", numbered(n));
    await expect(report(ANA, "person", BEN)).rejects.toMatchObject(raises("too-many"));
    await report(DEV, "person", BEN);
    await db.admin("update private.usage set since = now() - interval '25 hours'");
    await report(ANA, "person", BEN);
    expect(await count(db, "public.reports")).toBe(2);
  });

  test("need a reason from the list", async () => {
    await expect(report(ANA, "person", BEN, "boring")).rejects.toMatchObject({ code: "23514" });
  });
});
