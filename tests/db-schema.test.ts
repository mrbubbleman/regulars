// Constraints and rules that every table and function must follow. PGlite over a stub: see tests/helpers/db.ts.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { FLAVOURS } from "@/lib/flavours";
import { DRINKS } from "@/lib/types";
import { addCoffee, ANA, NEW_COFFEE, openTestDb, photoPath, seed, type CoffeeInput, type TestDb } from "./helpers/db";

const CHECK_FAILED = { code: "23514" };
let db: TestDb;

beforeAll(async () => {
  db = await openTestDb();
  await seed(db);
});
afterAll(() => db.close());

describe("coffee constraints", () => {
  const place = { placeRef: null, name: "Test place" };
  const save = (change: Partial<CoffeeInput>) => addCoffee(db, ANA, { id: NEW_COFFEE, cafe: place, ...change });

  test("every flavour and drink the app offers is accepted", async () => {
    for (const { id } of FLAVOURS) await save({ flavours: [id] });
    for (const drink of DRINKS) await save({ drink });
    await save({ flavours: FLAVOURS.slice(0, 4).map(({ id }) => id), note: "x".repeat(280) });
  });

  test.each<[string, Partial<CoffeeInput>]>([
    ["no flavours", { flavours: [] }],
    ["five flavours", { flavours: FLAVOURS.slice(0, 5).map(({ id }) => id) }],
    ["a repeated flavour", { flavours: ["nutty", "berry", "nutty"] }],
    ["an unknown flavour", { flavours: ["metal"] }],
    ["an unknown drink", { drink: "Tea" }],
    ["a long note", { note: "x".repeat(281) }],
    ["another person's photo", { photoPath: photoPath("b0000000-0000-4000-8000-000000000002", NEW_COFFEE) }],
    ["another coffee's photo", { photoPath: photoPath(ANA, ANA) }],
  ])("refuses %s", async (_what, change) => {
    await expect(save(change)).rejects.toMatchObject(CHECK_FAILED);
  });

  test("refuses a missing flavour and a missing verdict", async () => {
    const insert = (flavours: string, goBack: string) =>
      db.admin(
        `insert into public.coffees (id, user_id, cafe_id, drink, flavours, go_back)
         select gen_random_uuid(), user_id, cafe_id, 'Latte', ${flavours}, ${goBack} from public.coffees limit 1`,
      );
    await expect(insert("array['nutty', null]", "true")).rejects.toMatchObject(CHECK_FAILED);
    await expect(insert("'[2:3]={nutty,nutty}'::text[]", "true")).rejects.toMatchObject(CHECK_FAILED);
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

test.each(["", "  ", " Ana", "x".repeat(41)])("a profile cannot be called %j", async (name) => {
  await expect(db.as(ANA, "select public.set_name($1)", [name])).rejects.toMatchObject(CHECK_FAILED);
});

describe("rules for the whole schema", () => {
  test("row level security is on for every table", async () => {
    const tables = await db.admin(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'",
    );
    expect(tables).toHaveLength(5);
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
      expect(fn.prosecdef, String(fn.proname)).toBe(fn.schema === "private");
    }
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
       where contype = 'f' and connamespace = 'public'::regnamespace and not exists (
         select 1 from pg_index i where i.indrelid = c.conrelid and i.indpred is null and i.indkey[0] = c.conkey[1]
       )`,
    );
    expect(missing).toEqual([]);
  });
});
