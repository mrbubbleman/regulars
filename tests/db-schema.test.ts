// Constraints and rules that every table and function must follow. PGlite over a stub: see tests/helpers/db.ts.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { FLAVOURS } from "@/lib/flavours";
import { DRINKS, VERDICTS } from "@/lib/types";
import {
  addCoffee,
  ANA,
  call,
  NEW_COFFEE,
  openTestDb,
  photoPath,
  raises,
  seed,
  type CoffeeInput,
  type TestDb,
} from "./helpers/db";

const CHECK_FAILED = { code: "23514" };
let db: TestDb;

beforeAll(async () => {
  db = await openTestDb();
  await seed(db);
}, 60_000);
afterAll(() => db.close());

describe("coffee constraints", () => {
  const place = { placeRef: null, name: "Test place" };
  const save = (change: Partial<CoffeeInput>) => addCoffee(db, ANA, { id: NEW_COFFEE, cafe: place, ...change });

  test("every flavour, drink and verdict the app offers is accepted", async () => {
    for (const { id } of FLAVOURS) await save({ flavours: [id] });
    for (const drink of DRINKS) await save({ drink });
    for (const verdict of VERDICTS) await save({ verdict });
    await save({ flavours: FLAVOURS.slice(0, 4).map(({ id }) => id), note: "x".repeat(280) });
  });

  test.each<[string, Partial<CoffeeInput>]>([
    ["no flavours", { flavours: [] }],
    ["five flavours", { flavours: FLAVOURS.slice(0, 5).map(({ id }) => id) }],
    ["a repeated flavour", { flavours: ["nutty", "berry", "nutty"] }],
    ["an unknown flavour", { flavours: ["metal"] }],
    ["an unknown drink", { drink: "Tea" }],
    ["an unknown verdict", { verdict: "great" }],
    ["a long note", { note: "x".repeat(281) }],
    ["another person's photo", { photoPath: photoPath("b0000000-0000-4000-8000-000000000002", NEW_COFFEE) }],
    ["another coffee's photo", { photoPath: photoPath(ANA, ANA) }],
  ])("refuses %s", async (_what, change) => {
    await expect(save(change)).rejects.toMatchObject(CHECK_FAILED);
  });

  test("refuses a missing flavour and a missing verdict", async () => {
    const insert = (flavours: string, verdict: string) =>
      db.admin(
        `insert into public.coffees (id, user_id, cafe_id, drink, flavours, verdict)
         select gen_random_uuid(), user_id, cafe_id, 'Latte', ${flavours}, ${verdict} from public.coffees limit 1`,
      );
    await expect(insert("array['nutty', null]", "'back'")).rejects.toMatchObject(CHECK_FAILED);
    await expect(insert("'[2:3]={nutty,nutty}'::text[]", "'back'")).rejects.toMatchObject(CHECK_FAILED);
    await expect(insert("array['nutty']", "null")).rejects.toMatchObject({ code: "23502" });
  });
});

test.each([
  ["a blank name", "'', null, 1, 1"],
  ["a name of 81 characters", "repeat('x', 81), null, 1, 1"],
  ["an address of 201 characters", "'Place', repeat('x', 201), 1, 1"],
  ["a latitude past the pole", "'Place', null, 90.1, 1"],
  ["a longitude that is not a number", "'Place', null, 1, 'NaN'"],
])("a cafe cannot have %s", async (_what, values) => {
  await expect(db.admin(`insert into public.cafes (name, address, lat, lng) values (${values})`)).rejects.toMatchObject(
    CHECK_FAILED,
  );
});

describe("profile constraints", () => {
  const save = (name: string, username: string, city: string | null = null, visibility = "private") =>
    call(db, ANA, "save_profile", name, username, city, visibility);

  test.each<[string, Parameters<typeof save>]>([
    ["a blank name", ["", "ana"]],
    ["spaces for a name", ["  ", "ana"]],
    ["a name with a space in front", [" Ana", "ana"]],
    ["a name of 41 characters", ["x".repeat(41), "ana"]],
    ["a username of 2", ["Ana", "an"]],
    ["a username of 21", ["Ana", "a".repeat(21)]],
    ["a capital in the username", ["Ana", "Ana"]],
    ["a dash in the username", ["Ana", "ana-b"]],
    ["an accent in the username", ["Ana", "an\u00e1"]],
    ["a line break after the username", ["Ana", "ana\n"]],
    ["a blank city", ["Ana", "ana", ""]],
    ["a city of 61 characters", ["Ana", "ana", "x".repeat(61)]],
    ["an unknown visibility", ["Ana", "ana", null, "friends"]],
  ])("refuses %s", async (_what, change) => {
    await expect(save(...change)).rejects.toMatchObject(CHECK_FAILED);
  });

  test("a username that is taken or reserved gets the same answer", async () => {
    for (const username of ["ben", "admin", "settings", "leaderboard", "regulars", "regulars_team", "_support"]) {
      await expect(save("Ana", username), username).rejects.toMatchObject(raises("username-taken"));
    }
    await save("Ana", "adminton");
    await save("Ana", "ana");
  });

  test("a new account is private unless it says otherwise", async () => {
    const [row] = await db.admin(
      "select column_default from information_schema.columns where table_name = 'profiles' and column_name = 'visibility'",
    );
    expect(row?.column_default).toBe("'private'::text");
  });
});

describe("rules for the whole schema", () => {
  test("row level security is on for every table", async () => {
    const tables = await db.admin(
      "select relname, relrowsecurity from pg_class where relnamespace in ('public'::regnamespace, 'private'::regnamespace) and relkind = 'r'",
    );
    expect(tables).toHaveLength(13);
    expect(tables.filter((table) => table.relrowsecurity !== true)).toEqual([]);
  });

  test("every function pins its search path, and definer functions stay out of public", async () => {
    const functions = await db.admin(
      `select proname, prosecdef, pronamespace::regnamespace::text as schema, proconfig
       from pg_proc where pronamespace in ('public'::regnamespace, 'private'::regnamespace)`,
    );
    expect(functions.length).toBeGreaterThan(10);
    for (const fn of functions) {
      expect(fn.proconfig, String(fn.proname)).toEqual(['search_path=""']);
      if (fn.schema === "public") expect(fn.prosecdef, String(fn.proname)).toBe(false);
    }
  });

  test("every definer function I can call checks who is asking", async () => {
    // Each names auth.uid() itself, or reaches it through private.me() or private.circle().
    const unchecked = await db.admin(
      `select proname from pg_proc
       where pronamespace = 'private'::regnamespace and prosecdef
         and has_function_privilege('authenticated', oid, 'execute')
         and prosrc !~ '(auth\\.uid|private\\.me|private\\.circle|private\\.open_follows|private\\.public_coffees)'`,
    );
    // It takes a lock, and reads and returns nothing.
    expect(unchecked).toEqual([{ proname: "lock_lists" }]);
  });

  test("nothing in private can be read as a table", async () => {
    const readable = await db.admin(
      `select c.relname from pg_class c, unnest(array['anon', 'authenticated']) as r (role)
       where c.relnamespace = 'private'::regnamespace and c.relkind in ('r', 'v')
         and has_table_privilege(r.role, c.oid, 'select, insert, update, delete')`,
    );
    expect(readable).toEqual([]);
  });

  test("the only tables the API can write directly are profiles and coffees", async () => {
    const writable = await db.admin(
      `select c.relname from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (
         has_any_column_privilege('authenticated', c.oid, 'insert, update')
         or has_table_privilege('authenticated', c.oid, 'delete, truncate')
       ) order by 1`,
    );
    expect(writable.map((row) => row.relname)).toEqual(["coffees", "profiles"]);
  });

  test("anon can run no function and reach nothing private", async () => {
    const [row] = await db.admin(
      `select has_schema_privilege('anon', 'private', 'usage') as schema, array(
         select oid::regprocedure::text from pg_proc
         where pronamespace in ('public'::regnamespace, 'private'::regnamespace)
           and has_function_privilege('anon', oid, 'execute')
       ) as functions`,
    );
    expect(row).toEqual({ schema: false, functions: [] });
  });

  test("every foreign key leads an index", async () => {
    const missing = await db.admin(
      `select conrelid::regclass::text as table, conkey from pg_constraint c
       where contype = 'f' and connamespace in ('public'::regnamespace, 'private'::regnamespace) and not exists (
         select 1 from pg_index i where i.indrelid = c.conrelid and i.indpred is null and i.indkey[0] = c.conkey[1]
       )`,
    );
    expect(missing).toEqual([]);
  });
});
