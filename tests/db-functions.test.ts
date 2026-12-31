// The functions behind the Data API. PGlite over a stub: see tests/helpers/db.ts.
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
  count,
  DENIED,
  DEV,
  list,
  NEW_COFFEE,
  numbered,
  openTestDb,
  photoPath,
  raises,
  seed,
  type TestDb,
} from "./helpers/db";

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

describe("add_coffee", () => {
  const byHand = { placeRef: null, name: "Bench by the canal" };

  test("saving a hand-added cafe twice stores one coffee and one cafe", async () => {
    const before = Number(await count(db, "public.cafes"));
    const first = await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand });
    expect(await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand })).toEqual(first);
    expect(await count(db, "public.cafes")).toBe(before + 1);
    expect(await count(db, `public.coffees where id = '${NEW_COFFEE}'`)).toBe(1);
  });

  test("a retry after an edit keeps the date and takes the newer details", async () => {
    await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand, note: "First" });
    const [before] = await db.admin("select had_at::text from public.coffees where id = $1", [NEW_COFFEE]);
    await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand, note: "Second", verdict: "once" });
    expect(
      await db.admin("select had_at::text, note, verdict from public.coffees where id = $1", [NEW_COFFEE]),
    ).toEqual([{ ...before, note: "Second", verdict: "once" }]);
  });

  test("a retry without the photo reports the file that is no longer used", async () => {
    const path = photoPath(ANA, NEW_COFFEE);
    expect((await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand, photoPath: path })).unused_photo).toBeNull();
    expect((await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand })).unused_photo).toBe(path);
  });

  test("a retry at a different cafe is refused rather than ignored", async () => {
    await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand });
    for (const cafe of [
      { id: benCafe },
      { placeRef: "osm:N100", name: "Kiln Lane Coffee" },
      { ...byHand, name: "X" },
    ]) {
      await expect(addCoffee(db, ANA, { id: NEW_COFFEE, cafe })).rejects.toMatchObject(raises("coffee-elsewhere"));
    }
  });

  test("a coffee that fails to save leaves no cafe behind", async () => {
    const before = await count(db, "public.cafes");
    await expect(addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand, drink: "Tea" })).rejects.toThrow();
    expect(await count(db, "public.cafes")).toBe(before);
  });

  test("the same place is added once per person", async () => {
    const place = { placeRef: "osm:N100", name: "Another name for it" };
    const mine = await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: place });
    const again = await addCoffee(db, ANA, { id: "e1000000-0000-4000-8000-000000000006", cafe: place });
    expect(again.cafe_id).toBe(mine.cafe_id);
    expect(mine.cafe_id).not.toBe(benCafe);
    expect(await count(db, "public.cafes where place_ref = 'osm:N100'")).toBe(2);
  });

  test("a friend's cafe from the map becomes my own copy, and one added by hand stays theirs", async () => {
    const mine = await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: { id: benCafe } });
    expect(mine.cafe_id).not.toBe(benCafe);
    expect(await db.as(ANA, "select name, place_ref from public.cafes where id = $1", [mine.cafe_id])).toEqual([
      { name: "Kiln Lane Coffee", place_ref: "osm:N100" },
    ]);
    expect(await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: { id: benCafe } })).toEqual(mine);
    expect((await addCoffee(db, BEN, { id: numbered(1), cafe: { id: anaCafe } })).cafe_id).toBe(anaCafe);
  });

  test("a hidden cafe and a missing one get the same answer", async () => {
    for (const id of [caraCafe, "00000000-0000-4000-8000-000000000000"]) {
      await expect(addCoffee(db, ANA, { id: NEW_COFFEE, cafe: { id } })).rejects.toMatchObject(
        raises("cafe-not-found"),
      );
    }
  });

  test("another person's coffee id cannot be taken over", async () => {
    await expect(addCoffee(db, ANA, { id: BEN_COFFEE, cafe: { id: benCafe } })).rejects.toMatchObject({
      code: "23505",
    });
    expect(await count(db, `public.coffees where id = '${BEN_COFFEE}' and user_id = '${BEN}'`)).toBe(1);
  });
});

describe("invites", () => {
  const preview = async (caller: string, code: string) =>
    (await db.as(caller, "select * from public.preview_invite($1)", [code]))[0];
  const accept = (caller: string, code: string) => db.as(caller, "select public.accept_invite($1)", [code]);
  const invite = async (caller: string) => String((await db.as(caller, "select public.create_invite() as c"))[0]?.c);
  const expire = (code: string) =>
    db.admin("update public.invites set expires_at = now() - interval '1 second' where code = $1", [code]);

  test("codes are 32 random hex characters and last 14 days", async () => {
    const code = await invite(ANA);
    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(await invite(ANA)).not.toBe(code);
    expect(
      await db.admin(
        "select extract(epoch from expires_at - now())::int / 86400.0 > 13.9 as ok from public.invites where code = $1",
        [code],
      ),
    ).toEqual([{ ok: true }]);
  });

  test("two people can accept one invite, and accepting twice changes nothing", async () => {
    const code = await invite(ANA);
    await accept(CARA, code);
    await accept(DEV, code);
    await accept(DEV, code);
    const people = async (caller: string, kind: string) =>
      list(at(await call(db, caller, "load"), "people", kind)).map((person) => at(person, "name"));
    for (const kind of ["following", "followers"]) {
      expect(await people(ANA, kind)).toEqual(["Ben", "Cara", "Dev"]);
      expect(await people(DEV, kind)).toEqual(["Ana"]);
    }
  });

  test("preview tells valid, already following and own apart", async () => {
    const code = await invite(ANA);
    expect(await preview(DEV, code)).toEqual({ status: "valid", inviter_name: "Ana" });
    expect(await preview(BEN, code)).toEqual({ status: "already-following", inviter_name: "Ana" });
    expect(await preview(ANA, code)).toEqual({ status: "own", inviter_name: null });
  });

  test("an expired code and an unknown code look the same", async () => {
    const code = await invite(ANA);
    await expire(code);
    for (const each of [code, "nonsense"]) {
      for (const caller of [ANA, BEN, DEV]) {
        expect(await preview(caller, each)).toEqual({ status: "invalid", inviter_name: null });
        await expect(accept(caller, each)).rejects.toMatchObject(raises("invite-invalid"));
      }
    }
  });

  test("I cannot accept my own invite", async () => {
    await expect(accept(ANA, await invite(ANA))).rejects.toMatchObject(raises("invite-own"));
  });

  test("anon can use none of the functions", async () => {
    const functions = await db.admin(
      `select oid::regprocedure::text as name, array(select format_type(t, null) from unnest(proargtypes) t) as types
       from pg_proc where pronamespace = 'public'::regnamespace`,
    );
    expect(functions.length).toBeGreaterThan(20);
    for (const { name, types } of functions) {
      const args = list(types).map((type) => `null::${String(type)}`);
      const sql = `select ${String(name).replace(/\(.*/, "")}(${args.join(", ")})`;
      await expect(db.as("anon", sql), sql).rejects.toMatchObject(DENIED);
    }
  });

  test("before choosing a name I can see who invited me, and do nothing else", async () => {
    const code = await invite(ANA);
    const newcomer = "f0000000-0000-4000-8000-000000000006";
    await db.admin("insert into auth.users (id) values ($1)", [newcomer]);
    expect(await preview(newcomer, code)).toEqual({ status: "valid", inviter_name: "Ana" });
    expect(at(await call(db, newcomer, "load"), "me")).toBeNull();
    for (const [name, ...args] of [
      ["accept_invite", code],
      ["search_people", "ana"],
      ["load_profile", "ana"],
      ["follow", ANA],
      ["create_invite"],
      ["city_leaderboard"],
    ] as const) {
      await expect(call(db, newcomer, name, ...args), name).rejects.toMatchObject(raises("no-profile"));
    }
  });
});

describe("delete_account", () => {
  const removePhotos = (caller: string) =>
    db.asStorage(caller, "delete from storage.objects where name like $1", [`${caller}/%`]);
  const deleteAccount = (caller: string) => db.as(caller, "select public.delete_account()");

  test("refuses while photos remain, and changes nothing", async () => {
    await expect(deleteAccount(ANA)).rejects.toMatchObject(raises("photos-remain"));
    expect(await count(db, `public.coffees where user_id = '${ANA}'`)).toBe(1);
    expect(await count(db, `auth.users where id = '${ANA}'`)).toBe(1);
  });

  test("works when friends logged at my cafes, which they keep", async () => {
    await addCoffee(db, BEN, { id: NEW_COFFEE, cafe: { id: anaCafe } });
    await removePhotos(ANA);
    await deleteAccount(ANA);
    await deleteAccount(ANA); // The reply may have been lost, so again must be harmless.
    for (const table of ["auth.users where id", "public.profiles where id", "public.coffees where user_id"]) {
      expect(await count(db, `${table} = '${ANA}'`), table).toBe(0);
    }
    expect(await db.as(BEN, "select name from public.cafes where id = $1", [anaCafe])).toEqual([
      { name: "Ana's kitchen" },
    ]);
  });

  test("every table forgets me, and other people's lists close up", async () => {
    await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: { id: benCafe } });
    await call(db, ANA, "set_want", null, "osm:N300", "Penny Alder", null, 1, 1, true);
    await call(db, ANA, "set_like", BEN_COFFEE, true);
    await call(db, BEN, "set_like", ANA_COFFEE, true);
    await call(db, ANA, "add_comment", numbered(1), BEN_COFFEE, "Lovely");
    await call(db, BEN, "add_comment", numbered(2), ANA_COFFEE, "Lovely");
    await call(db, ANA, "report", "person", BEN, "spam");
    await call(db, BEN, "report", "person", ANA, "spam");
    await call(db, ANA, "block", DEV);
    await call(db, CARA, "block", ANA);
    await call(db, ANA, "create_invite");
    await removePhotos(ANA);
    await deleteAccount(ANA);
    // Every column in our tables that points at a person, found rather than listed, so a new table cannot be missed.
    const columns = await db.admin(
      `select conrelid::regclass::text as "table", attname as "column" from pg_constraint
       join pg_attribute on attrelid = conrelid and attnum = conkey[1]
       where contype = 'f' and confrelid = 'public.profiles'::regclass`,
    );
    expect(columns).toHaveLength(15);
    for (const { table, column } of columns) {
      expect(await count(db, `${String(table)} where ${String(column)} = '${ANA}'`), String(table)).toBe(0);
    }
    expect(await count(db, "public.cafes where created_by is null")).toBe(0);
  });

  test("deleting the sign-in from the dashboard works too", async () => {
    await addCoffee(db, BEN, { id: NEW_COFFEE, cafe: { id: anaCafe } });
    await addCoffee(db, ANA, { id: numbered(1), cafe: { placeRef: null, name: "Bench by the canal" } });
    await db.admin("delete from auth.users where id = $1", [ANA]);
    expect(await count(db, `public.rankings where user_id = '${ANA}'`)).toBe(0);
    expect(await count(db, "public.cafes where name = 'Bench by the canal'")).toBe(0);
    expect(await count(db, `public.cafes where id = '${anaCafe}'`)).toBe(1);
  });

  test("a cafe nobody else logged at goes with me", async () => {
    await removePhotos(ANA);
    await deleteAccount(ANA);
    expect(await count(db, `public.cafes where id = '${anaCafe}'`)).toBe(0);
  });

  test("a cafe left behind goes when the last coffee there does", async () => {
    await addCoffee(db, BEN, { id: NEW_COFFEE, cafe: { id: anaCafe } });
    await removePhotos(ANA);
    await deleteAccount(ANA);
    await db.as(BEN, "delete from public.coffees where id = $1", [NEW_COFFEE]);
    expect(await count(db, `public.cafes where id = '${anaCafe}'`)).toBe(0);
  });

  test("a token issued before deletion can create nothing and see nothing", async () => {
    await removePhotos(ANA);
    await deleteAccount(ANA);
    const place = { placeRef: "osm:N1", name: "Ghost cafe" };
    await expect(call(db, ANA, "save_profile", "Ghost", "ghost", null, "public")).rejects.toMatchObject({
      code: "23503",
    });
    await expect(addCoffee(db, ANA, { id: NEW_COFFEE, cafe: place })).rejects.toMatchObject(raises("no-profile"));
    await expect(call(db, ANA, "create_invite")).rejects.toMatchObject(raises("no-profile"));
    await expect(
      db.asStorage(ANA, "insert into storage.objects (bucket_id, name) values ('coffee-photos', $1)", [
        photoPath(ANA, NEW_COFFEE),
      ]),
    ).rejects.toMatchObject(DENIED);
    for (const table of ["public.profiles", "public.cafes", "public.coffees", "storage.objects"]) {
      expect(await db.as(ANA, `select 1 from ${table}`), table).toEqual([]);
    }
  });
});
