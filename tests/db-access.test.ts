// Who can read and write what. Runs the real migration on PGlite over a stub of Supabase: see tests/helpers/db.ts.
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
  DENIED,
  DEV,
  list,
  NEW_COFFEE,
  numbered,
  openTestDb,
  photoPath,
  seed,
  type TestDb,
} from "./helpers/db";

const TABLES = [
  "profiles",
  "cafes",
  "coffees",
  "rankings",
  "wants",
  "follows",
  "blocks",
  "invites",
  "likes",
  "comments",
  "reports",
];

let db: TestDb;
let anaCafe: string;
let benCafe: string;
let caraCafe: string;

beforeAll(async () => {
  db = await openTestDb();
}, 60_000);
beforeEach(async () => {
  await db.reset();
  ({ anaCafe, benCafe, caraCafe } = await seed(db));
});
afterAll(() => db.close());

const column = async (caller: string, sql: string): Promise<unknown[]> =>
  (await db.as(caller, sql)).map((row) => Object.values(row)[0]).sort();

describe("reading", () => {
  test("profiles: me and the people who approved me only", async () => {
    expect(await column(ANA, "select name from public.profiles")).toEqual(["Ana", "Ben"]);
    expect(await column(BEN, "select name from public.profiles")).toEqual(["Ana", "Ben", "Cara"]);
    expect(await column(DEV, "select name from public.profiles")).toEqual(["Dev"]);
  });

  test("coffees: mine and my friends' only, not a friend of a friend's", async () => {
    expect(await column(ANA, "select id from public.coffees")).toEqual([ANA_COFFEE, BEN_COFFEE]);
    expect(await column(BEN, "select id from public.coffees")).toEqual([ANA_COFFEE, BEN_COFFEE, CARA_COFFEE]);
    expect(await column(DEV, "select id from public.coffees")).toEqual([]);
  });

  test("cafes: those I added or my circle has been to", async () => {
    expect(await column(ANA, "select id from public.cafes")).toEqual([anaCafe, benCafe].sort());
    expect(await column(CARA, "select id from public.cafes")).toEqual([benCafe, caraCafe].sort());
    expect(await column(DEV, "select id from public.cafes")).toEqual([]);
  });

  test("a cafe I added stays visible to me after my coffee there is deleted", async () => {
    await db.as(ANA, "delete from public.coffees where id = $1", [ANA_COFFEE]);
    expect(await column(ANA, "select id from public.cafes")).toContain(anaCafe);
    expect(await column(BEN, "select id from public.cafes")).not.toContain(anaCafe);
  });

  test("who added a cafe is hidden", async () => {
    await expect(db.as(ANA, "select created_by from public.cafes")).rejects.toMatchObject(DENIED);
  });

  test("rankings: mine and those of people who approved me", async () => {
    expect(await column(ANA, "select cafe_id from public.rankings")).toEqual([anaCafe, benCafe].sort());
    expect(await column(DEV, "select cafe_id from public.rankings")).toEqual([]);
  });

  test("my Want to try list is mine alone, even from a friend", async () => {
    await call(db, ANA, "set_want", benCafe, null, null, null, null, null, true);
    expect(await column(ANA, "select user_id from public.wants")).toEqual([ANA]);
    expect(await column(BEN, "select user_id from public.wants")).toEqual([]);
    expect(await column(DEV, "select user_id from public.wants")).toEqual([]);
  });

  test("likes and comments: only on coffees I can see, and my own comments", async () => {
    await call(db, BEN, "set_like", CARA_COFFEE, true);
    await call(db, BEN, "add_comment", numbered(1), CARA_COFFEE, "Save me a seat");
    for (const table of ["likes", "comments"]) {
      const sql = `select coffee_id from public.${table}`;
      expect(await column(CARA, sql), table).toEqual([CARA_COFFEE]);
      expect(await column(BEN, sql), table).toEqual([CARA_COFFEE]);
      expect(await column(ANA, sql), table).toEqual([]);
      expect(await column(DEV, sql), table).toEqual([]);
    }
  });

  test("a place added by hand is not shown to friends of a guest there", async () => {
    // Ben has a coffee in Ana's kitchen. Cara knows Ben and not Ana.
    await addCoffee(db, BEN, { id: NEW_COFFEE, cafe: { id: anaCafe }, photoPath: photoPath(BEN, NEW_COFFEE) });
    await db.asStorage(BEN, "insert into storage.objects (bucket_id, name) values ('coffee-photos', $1)", [
      photoPath(BEN, NEW_COFFEE),
    ]);
    await call(db, ANA, "add_comment", numbered(1), NEW_COFFEE, "Mind the step");
    await call(db, ANA, "set_like", NEW_COFFEE, true);
    expect(await column(CARA, "select id from public.cafes")).not.toContain(anaCafe);
    expect(await column(CARA, "select id from public.coffees")).not.toContain(NEW_COFFEE);
    expect(await column(CARA, "select cafe_id from public.rankings")).not.toContain(anaCafe);
    expect(await column(CARA, "select name from storage.objects")).not.toContain(photoPath(BEN, NEW_COFFEE));
    expect(await column(CARA, "select coffee_id from public.likes")).toEqual([]);
    expect(await column(CARA, "select coffee_id from public.comments")).toEqual([]);
    // Ana's kitchen went above Kiln Lane, and Cara must not see that something is missing from the top.
    expect(await db.admin("select position from public.rankings where cafe_id = $1", [anaCafe])).toContainEqual({
      position: 0,
    });
    const snapshot = await call(db, CARA, "load");
    const bens = list(at(snapshot, "rankings")).filter((row) => at(row, "user_id") === BEN);
    expect(bens).toEqual([{ user_id: BEN, cafe_id: benCafe, verdict: "back", position: 0 }]);
    // Ana, who added it, sees Ben's coffee there.
    expect(await column(ANA, "select id from public.coffees")).toContain(NEW_COFFEE);
  });

  test("photos: mine and those on coffees I can see", async () => {
    const sql = "select name from storage.objects";
    expect(await column(ANA, sql)).toEqual([photoPath(ANA, ANA_COFFEE), photoPath(BEN, BEN_COFFEE)]);
    expect(await column(DEV, sql)).toEqual([]);
  });

  test("a friend cannot see an uploaded photo until its coffee is saved", async () => {
    const path = photoPath(ANA, NEW_COFFEE);
    await db.asStorage(ANA, "insert into storage.objects (bucket_id, name) values ('coffee-photos', $1)", [path]);
    expect(await column(ANA, "select name from storage.objects")).toContain(path);
    expect(await column(BEN, "select name from storage.objects")).not.toContain(path);
  });

  test.each(["follows", "blocks", "invites", "reports"])("%s cannot be read by anyone directly", async (table) => {
    await expect(db.as(ANA, `select * from public.${table}`)).rejects.toMatchObject(DENIED);
  });

  test.each(TABLES)("anon cannot read %s", async (table) => {
    await expect(db.as("anon", `select * from public.${table}`)).rejects.toMatchObject(DENIED);
  });

  test("anon sees no photos", async () => {
    expect(await column("anon", "select name from storage.objects")).toEqual([]);
  });
});

describe("writing", () => {
  const insertCoffee = (caller: string, userId: string, cafeId: string) =>
    db.as(
      caller,
      `insert into public.coffees (id, user_id, cafe_id, drink, flavours, verdict)
       values ($1, $2, $3, 'Latte', '{creamy}', 'back')`,
      [NEW_COFFEE, userId, cafeId],
    );

  test("I can log at a cafe I can see", async () => {
    await insertCoffee(ANA, ANA, benCafe);
    expect(await column(BEN, "select id from public.coffees")).toContain(NEW_COFFEE);
  });

  test.each([
    ["a friend", BEN],
    ["a stranger", DEV],
  ])("I cannot log a coffee as %s", async (_who, victim) => {
    await expect(insertCoffee(ANA, victim, anaCafe)).rejects.toMatchObject(DENIED);
  });

  test("a hidden cafe and a missing cafe are refused in exactly the same way", async () => {
    const failure = async (cafeId: string) => {
      try {
        await insertCoffee(DEV, DEV, cafeId);
      } catch (error) {
        return error instanceof Error && "code" in error ? [error.code, error.message] : error;
      }
      return "allowed";
    };
    const hidden = await failure(anaCafe);
    expect(hidden).toEqual(await failure("00000000-0000-4000-8000-000000000000"));
    expect(hidden).toContain("42501");
  });

  test("I can edit my own coffee, and nobody else can", async () => {
    const edit = "update public.coffees set note = 'Changed' where id = $1 returning id";
    expect(await db.as(ANA, edit, [ANA_COFFEE])).toHaveLength(1);
    expect(await db.as(BEN, edit, [ANA_COFFEE])).toHaveLength(0);
    expect(await db.as(DEV, edit, [ANA_COFFEE])).toHaveLength(0);
  });

  test.each(["user_id", "cafe_id", "had_at", "id"])("the %s of a coffee is fixed", async (name) => {
    await expect(db.as(ANA, `update public.coffees set ${name} = ${name}`)).rejects.toMatchObject(DENIED);
  });

  test("I can delete my own coffee, and nobody else can", async () => {
    const remove = "delete from public.coffees where id = $1 returning id";
    expect(await db.as(BEN, remove, [ANA_COFFEE])).toHaveLength(0);
    expect(await db.as(DEV, remove, [ANA_COFFEE])).toHaveLength(0);
    expect(await db.as(ANA, remove, [ANA_COFFEE])).toHaveLength(1);
  });

  test("I can rename myself, and nobody else can", async () => {
    const rename = "update public.profiles set name = 'Renamed' where id = $1 returning id";
    expect(await db.as(BEN, rename, [ANA])).toHaveLength(0);
    expect(await db.as(DEV, rename, [ANA])).toHaveLength(0);
    expect(await db.as(ANA, rename, [ANA])).toHaveLength(1);
  });

  test("I cannot create a profile for someone else", async () => {
    const id = "f0000000-0000-4000-8000-000000000006";
    await db.admin("insert into auth.users (id) values ($1)", [id]);
    const create = "insert into public.profiles (id, name, username) values ($1, 'Forged', 'forged')";
    await expect(db.as(DEV, create, [id])).rejects.toMatchObject(DENIED);
    await db.as(id, create, [id]);
  });

  test("nothing else can be written directly, by its owner or anyone", async () => {
    for (const sql of [
      `insert into public.cafes (created_by, name, lat, lng) values ('${ANA}', 'Forged', 1, 1)`,
      "update public.cafes set name = 'Poisoned'",
      "delete from public.cafes",
      `insert into public.follows (follower_id, followed_id, status) values ('${DEV}', '${ANA}', 'approved')`,
      "update public.follows set status = 'approved'",
      "delete from public.follows",
      `insert into public.blocks (blocker_id, blocked_id) values ('${ANA}', '${BEN}')`,
      "delete from public.blocks",
      `insert into public.invites (code, inviter_id) values ('guess', '${ANA}')`,
      "delete from public.invites",
      "update public.rankings set position = position + 1",
      "delete from public.rankings",
      `insert into public.wants (user_id, cafe_id) values ('${ANA}', '${anaCafe}')`,
      "delete from public.wants",
      `insert into public.likes (coffee_id, owner_id, user_id) values ('${ANA_COFFEE}', '${ANA}', '${BEN}')`,
      "delete from public.likes",
      `insert into public.comments (id, coffee_id, owner_id, user_id, text)
       values ('${NEW_COFFEE}', '${ANA_COFFEE}', '${ANA}', '${BEN}', 'Forged')`,
      "update public.comments set text = 'Changed'",
      "delete from public.comments",
      "delete from public.reports",
      "select * from private.usage",
      "delete from private.ranking_days",
      "select * from private.public_coffees",
    ]) {
      await expect(db.as(DEV, sql), sql).rejects.toMatchObject(DENIED);
      await expect(db.as(ANA, sql), sql).rejects.toMatchObject(DENIED);
    }
  });

  test("anon cannot write to any table", async () => {
    for (const table of TABLES) {
      await expect(db.as("anon", `insert into public.${table} default values`), table).rejects.toMatchObject(DENIED);
      await expect(db.as("anon", `delete from public.${table}`), table).rejects.toMatchObject(DENIED);
    }
  });
});

describe("photo bucket", () => {
  const upload = (caller: string, name: string, bucket = "coffee-photos") =>
    db.asStorage(caller, "insert into storage.objects (bucket_id, name) values ($1, $2)", [bucket, name]);

  test("is private, JPEG only and limited in size", async () => {
    const [bucket] = await db.admin(
      "select public, allowed_mime_types, file_size_limit::int from storage.buckets where id = 'coffee-photos'",
    );
    expect(bucket).toEqual({ public: false, allowed_mime_types: ["image/jpeg"], file_size_limit: 5242880 });
  });

  test("I can add to my own folder only", async () => {
    await upload(ANA, photoPath(ANA, NEW_COFFEE));
    await expect(upload(DEV, photoPath(ANA, CARA_COFFEE))).rejects.toMatchObject(DENIED);
    await expect(upload("anon", photoPath(ANA, CARA_COFFEE))).rejects.toMatchObject(DENIED);
  });

  test.each([`${ANA}/evil.html`, `${ANA}/nested/${NEW_COFFEE}.jpg`, `${NEW_COFFEE}.jpg`])(
    "refuses the path %s",
    async (name) => {
      await expect(upload(ANA, name)).rejects.toMatchObject(DENIED);
    },
  );

  test("refuses other buckets", async () => {
    await db.admin("insert into storage.buckets (id, name) values ('other', 'other') on conflict do nothing");
    await expect(upload(ANA, photoPath(ANA, NEW_COFFEE), "other")).rejects.toMatchObject(DENIED);
  });

  test("I can replace my own photo, but not move it into another folder", async () => {
    const mine = photoPath(ANA, ANA_COFFEE);
    const replace = "update storage.objects set owner_id = 'x' where name = $1 returning id";
    expect(await db.asStorage(ANA, replace, [mine])).toHaveLength(1);
    expect(await db.asStorage(BEN, replace, [mine])).toHaveLength(0);
    expect(await db.asStorage(DEV, replace, [mine])).toHaveLength(0);
    // Ben's coffee is visible to Ana, so once his file is gone only the update policy keeps hers out of its place.
    const bens = photoPath(BEN, BEN_COFFEE);
    await db.asStorage(BEN, "delete from storage.objects where name = $1", [bens]);
    await expect(
      db.asStorage(ANA, "update storage.objects set name = $2 where name = $1", [mine, bens]),
    ).rejects.toMatchObject(DENIED);
  });

  test("I can delete my own photo, and nobody else can", async () => {
    const remove = "delete from storage.objects where name = $1 returning id";
    const mine = photoPath(ANA, ANA_COFFEE);
    expect(await db.asStorage(BEN, remove, [mine])).toHaveLength(0);
    expect(await db.asStorage(DEV, remove, [mine])).toHaveLength(0);
    expect(await db.asStorage("anon", remove, [mine])).toHaveLength(0);
    expect(await db.asStorage(ANA, remove, [mine])).toHaveLength(1);
  });
});
