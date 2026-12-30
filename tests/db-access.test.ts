// Who can read and write what. Runs the real migration on PGlite over a stub of Supabase: see tests/helpers/db.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  ANA,
  ANA_COFFEE,
  BEN,
  BEN_COFFEE,
  CARA,
  CARA_COFFEE,
  DEV,
  NEW_COFFEE,
  openTestDb,
  photoPath,
  seed,
  type TestDb,
} from "./helpers/db";

const DENIED = { code: "42501" };

let db: TestDb;
let anaCafe: string;
let benCafe: string;
let caraCafe: string;

beforeAll(async () => {
  db = await openTestDb();
});
beforeEach(async () => {
  await db.reset();
  ({ anaCafe, benCafe, caraCafe } = await seed(db));
});
afterAll(() => db.close());

const column = async (caller: string, sql: string): Promise<unknown[]> =>
  (await db.as(caller, sql)).map((row) => Object.values(row)[0]).sort();

describe("reading", () => {
  test("profiles: me and my friends only", async () => {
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

  test("friendships: only my own list", async () => {
    expect(await column(ANA, "select friend_id from public.friendships")).toEqual([BEN]);
    expect(await column(DEV, "select friend_id from public.friendships")).toEqual([]);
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

  test("invites cannot be read by anyone, including the person who made them", async () => {
    await expect(db.as(ANA, "select code from public.invites")).rejects.toMatchObject(DENIED);
  });

  test.each(["profiles", "cafes", "coffees", "friendships", "invites"])("anon cannot read %s", async (table) => {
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
      `insert into public.coffees (id, user_id, cafe_id, drink, flavours, go_back)
       values ($1, $2, $3, 'Latte', '{creamy}', true)`,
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
    const create = "insert into public.profiles (id, name) values ($1, 'Forged')";
    await expect(db.as(DEV, create, [id])).rejects.toMatchObject(DENIED);
    await db.as(id, create, [id]);
  });

  test("a friendship cannot be forged, by its owner or a stranger", async () => {
    const forge = "insert into public.friendships (user_id, friend_id) values ($1, $2)";
    await expect(db.as(DEV, forge, [DEV, ANA])).rejects.toMatchObject(DENIED);
    await expect(db.as(DEV, forge, [ANA, DEV])).rejects.toMatchObject(DENIED);
  });

  test("a friendship cannot be half removed", async () => {
    await expect(db.as(ANA, "delete from public.friendships")).rejects.toMatchObject(DENIED);
  });

  test("cafes and invites cannot be written directly", async () => {
    for (const sql of [
      `insert into public.cafes (created_by, name, lat, lng) values ('${ANA}', 'Forged', 1, 1)`,
      "update public.cafes set name = 'Poisoned'",
      "delete from public.cafes",
      `insert into public.invites (code, inviter_id) values ('guess', '${ANA}')`,
      "delete from public.invites",
    ]) {
      await expect(db.as(DEV, sql), sql).rejects.toMatchObject(DENIED);
      await expect(db.as(ANA, sql), sql).rejects.toMatchObject(DENIED);
    }
  });

  test("anon cannot write to any table", async () => {
    for (const table of ["profiles", "cafes", "coffees", "friendships", "invites"]) {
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
