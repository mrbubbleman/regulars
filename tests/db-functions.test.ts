// The functions behind the Data API. PGlite over a stub: see tests/helpers/db.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  addCoffee,
  ANA,
  ANA_COFFEE,
  befriend,
  BEN,
  BEN_COFFEE,
  CARA,
  DEV,
  NEW_COFFEE,
  openTestDb,
  photoPath,
  seed,
  type TestDb,
} from "./helpers/db";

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

const count = async (from: string): Promise<unknown> =>
  (await db.admin(`select count(*)::int as n from ${from}`))[0]?.n;
const raises = (message: string) => ({ code: "P0001", message });

describe("add_coffee", () => {
  const byHand = { placeRef: null, name: "Bench by the canal" };

  test("saving a hand-added cafe twice stores one coffee and one cafe", async () => {
    const before = Number(await count("public.cafes"));
    const first = await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand });
    expect(await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand })).toEqual(first);
    expect(await count("public.cafes")).toBe(before + 1);
    expect(await count(`public.coffees where id = '${NEW_COFFEE}'`)).toBe(1);
  });

  test("a retry after an edit keeps the date and takes the newer details", async () => {
    await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand, note: "First" });
    const [before] = await db.admin("select had_at::text from public.coffees where id = $1", [NEW_COFFEE]);
    await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand, note: "Second", goBack: false });
    expect(
      await db.admin("select had_at::text, note, go_back from public.coffees where id = $1", [NEW_COFFEE]),
    ).toEqual([{ ...before, note: "Second", go_back: false }]);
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
    const before = await count("public.cafes");
    await expect(addCoffee(db, ANA, { id: NEW_COFFEE, cafe: byHand, drink: "Tea" })).rejects.toThrow();
    expect(await count("public.cafes")).toBe(before);
  });

  test("the same place is added once per person", async () => {
    const place = { placeRef: "osm:N100", name: "Another name for it" };
    const mine = await addCoffee(db, ANA, { id: NEW_COFFEE, cafe: place });
    const again = await addCoffee(db, ANA, { id: "e1000000-0000-4000-8000-000000000006", cafe: place });
    expect(again.cafe_id).toBe(mine.cafe_id);
    expect(mine.cafe_id).not.toBe(benCafe);
    expect(await count("public.cafes where place_ref = 'osm:N100'")).toBe(2);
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
    expect(await count(`public.coffees where id = '${BEN_COFFEE}' and user_id = '${BEN}'`)).toBe(1);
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
    const friends = await db.as(ANA, "select friend_id from public.friendships order by friend_id");
    expect(friends.map((row) => row.friend_id)).toEqual([BEN, CARA, DEV]);
    expect(await db.as(DEV, "select friend_id from public.friendships")).toEqual([{ friend_id: ANA }]);
  });

  test("preview tells valid, already friends and own apart", async () => {
    const code = await invite(ANA);
    expect(await preview(DEV, code)).toEqual({ status: "valid", inviter_name: "Ana" });
    expect(await preview(BEN, code)).toEqual({ status: "already-friends", inviter_name: "Ana" });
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
    for (const call of [
      "set_name('x')",
      "create_invite()",
      "preview_invite('x')",
      "accept_invite('x')",
      `remove_friend('${ANA}')`,
      "delete_account()",
    ]) {
      await expect(db.as("anon", `select public.${call}`), call).rejects.toMatchObject({ code: "42501" });
    }
    await expect(addCoffee(db, "anon", { id: NEW_COFFEE, cafe: { id: anaCafe } })).rejects.toMatchObject({
      code: "42501",
    });
  });
});

describe("remove_friend", () => {
  const remove = (caller: string, friend: string) => db.as(caller, "select public.remove_friend($1)", [friend]);
  const names = async (caller: string, sql: string) => (await db.as(caller, sql)).map((row) => Object.values(row)[0]);

  test("both lose each other's coffees, photos and profile", async () => {
    await remove(ANA, BEN);
    for (const [me, other, otherCoffee] of [
      [ANA, BEN, BEN_COFFEE],
      [BEN, ANA, ANA_COFFEE],
    ] as const) {
      expect(await names(me, "select id from public.profiles")).not.toContain(other);
      expect(await names(me, "select id from public.coffees")).not.toContain(otherCoffee);
      expect(await names(me, "select name from storage.objects")).not.toContain(photoPath(other, otherCoffee));
      expect(await names(me, "select friend_id from public.friendships")).not.toContain(other);
    }
  });

  test("a cafe both logged at stays with both, without the other's coffees", async () => {
    await addCoffee(db, BEN, { id: NEW_COFFEE, cafe: { id: anaCafe } });
    await remove(ANA, BEN);
    expect(await names(ANA, "select id from public.cafes")).toEqual([anaCafe]);
    expect(await names(BEN, "select id from public.cafes")).toContain(anaCafe);
    expect(await names(ANA, `select id from public.coffees where cafe_id = '${anaCafe}'`)).toEqual([ANA_COFFEE]);
    expect(await names(BEN, `select id from public.coffees where cafe_id = '${anaCafe}'`)).toEqual([NEW_COFFEE]);
  });

  test("a cafe only the friend logged at disappears", async () => {
    await remove(ANA, BEN);
    expect(await names(ANA, "select id from public.cafes")).toEqual([anaCafe]);
  });

  test("the removed person cannot come back through an old invite", async () => {
    const code = await befriend(db, ANA, DEV);
    await remove(ANA, DEV);
    await expect(db.as(DEV, "select public.accept_invite($1)", [code])).rejects.toMatchObject(raises("invite-invalid"));
  });

  test("a stranger cannot break up other people's friendship", async () => {
    await remove(DEV, ANA);
    expect(await count("public.friendships")).toBe(4);
  });
});

describe("delete_account", () => {
  const removePhotos = (caller: string) =>
    db.asStorage(caller, "delete from storage.objects where name like $1", [`${caller}/%`]);
  const deleteAccount = (caller: string) => db.as(caller, "select public.delete_account()");

  test("refuses while photos remain, and changes nothing", async () => {
    await expect(deleteAccount(ANA)).rejects.toMatchObject(raises("photos-remain"));
    expect(await count(`public.coffees where user_id = '${ANA}'`)).toBe(1);
    expect(await count(`auth.users where id = '${ANA}'`)).toBe(1);
  });

  test("works when friends logged at my cafes, which they keep", async () => {
    await addCoffee(db, BEN, { id: NEW_COFFEE, cafe: { id: anaCafe } });
    await removePhotos(ANA);
    await deleteAccount(ANA);
    await deleteAccount(ANA); // The reply may have been lost, so again must be harmless.
    for (const table of ["auth.users where id", "public.profiles where id", "public.coffees where user_id"]) {
      expect(await count(`${table} = '${ANA}'`), table).toBe(0);
    }
    expect(await count("public.friendships")).toBe(2);
    expect(await db.as(BEN, "select name from public.cafes where id = $1", [anaCafe])).toEqual([
      { name: "Ana's kitchen" },
    ]);
  });

  test("a cafe nobody else logged at goes with me", async () => {
    await removePhotos(ANA);
    await deleteAccount(ANA);
    expect(await count(`public.cafes where id = '${anaCafe}'`)).toBe(0);
  });

  test("a cafe left behind goes when the last coffee there does", async () => {
    await addCoffee(db, BEN, { id: NEW_COFFEE, cafe: { id: anaCafe } });
    await removePhotos(ANA);
    await deleteAccount(ANA);
    await db.as(BEN, "delete from public.coffees where id = $1", [NEW_COFFEE]);
    expect(await count(`public.cafes where id = '${anaCafe}'`)).toBe(0);
  });

  test("a token issued before deletion can create nothing and see nothing", async () => {
    await removePhotos(ANA);
    await deleteAccount(ANA);
    const place = { placeRef: "osm:N1", name: "Ghost cafe" };
    await expect(db.as(ANA, "select public.set_name('Ghost')")).rejects.toMatchObject({ code: "23503" });
    await expect(addCoffee(db, ANA, { id: NEW_COFFEE, cafe: place })).rejects.toMatchObject({ code: "23503" });
    await expect(db.as(ANA, "select public.create_invite()")).rejects.toMatchObject({ code: "23503" });
    await expect(
      db.asStorage(ANA, "insert into storage.objects (bucket_id, name) values ('coffee-photos', $1)", [
        photoPath(ANA, NEW_COFFEE),
      ]),
    ).rejects.toMatchObject({ code: "42501" });
    for (const table of ["public.profiles", "public.cafes", "public.coffees", "storage.objects"]) {
      expect(await db.as(ANA, `select 1 from ${table}`), table).toEqual([]);
    }
  });
});
