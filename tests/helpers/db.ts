// A throwaway Postgres (PGlite) with the real migration applied on top of a STUB of Supabase.
//
// What this proves: our tables, constraints, grants, policies and functions behave as tested in Postgres.
//
// What it does NOT prove, and needs a real project:
// - That hosted Supabase lets the migration's owner create these policies on storage.objects and delete from
//   auth.users. Here the owner is a superuser.
// - Anything done by the Auth, Storage or Data API servers: tokens, emails, signed URLs, file limits, the exposed
//   schema list, and files actually leaving the bucket.
// - Two requests at the same moment. PGlite has one connection, so locks are never contended.
// - The Postgres version: PGlite is newer than hosted Supabase.
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = new URL("../../supabase/migrations/20261230224925_init.sql", import.meta.url);

/**
 * STUB. The smallest copy of Supabase's roles and its auth and storage schemas that the migration needs.
 * Default privileges are the older, looser ones, so that a missing revoke in the migration shows up in tests.
 * protect_delete, operation and allow_any_operation are copied from Supabase Storage. The first blocks deleting files
 * with SQL. The others tell a policy which Storage request is running.
 */
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
  $$;

  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key, name text not null unique, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id), name text, owner_id text,
    unique (bucket_id, name)
  );
  alter table storage.buckets enable row level security;
  alter table storage.objects enable row level security;
  grant all on storage.buckets, storage.objects to anon, authenticated, service_role;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  create function storage.operation() returns text language plpgsql stable as $$
  begin
    return current_setting('storage.operation', true);
  end $$;
  create function storage.allow_any_operation(expected_operations text[]) returns boolean language sql stable as $$
    with current_operation as (select storage.operation() as raw_operation),
    normalized as (
      select case when raw_operation like 'storage.%' then substr(raw_operation, 9) else raw_operation end
        as current_operation
      from current_operation
    )
    select exists (
      select 1 from normalized n cross join lateral unnest(expected_operations) as expected_operation
      where expected_operation is not null and expected_operation <> ''
        and n.current_operation = case
          when expected_operation like 'storage.%' then substr(expected_operation, 9) else expected_operation
        end
    )
  $$;
  create function storage.protect_delete() returns trigger language plpgsql as $$
  begin
    if coalesce(current_setting('storage.allow_delete_query', true), 'false') != 'true' then
      raise exception 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'
        using errcode = '42501';
    end if;
    return null;
  end $$;
  create trigger protect_objects_delete before delete on storage.objects
    for each statement execute function storage.protect_delete();
`;

type Row = Record<string, unknown>;
/** A person's id sends their token. "anon" sends only the publishable key. */
type Caller = string;

type StorageOperation = "storage.object.sign_many" | "storage.object.list" | "storage.object.get_authenticated";

export interface TestDb {
  /** Runs as the owner, past every policy. For setting up and for checking what is really stored. */
  admin(sql: string, params?: unknown[]): Promise<Row[]>;
  /** Runs one statement in its own transaction as the Data API would for this caller. */
  as(caller: Caller, sql: string, params?: unknown[]): Promise<Row[]>;
  /** As above, through the Storage API, which may delete from storage.objects where policies allow. */
  asStorage(caller: Caller, sql: string, params?: unknown[], operation?: StorageOperation): Promise<Row[]>;
  /** Empties every table but keeps the schema and the bucket. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function openTestDb(): Promise<TestDb> {
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  await pg.exec(await readFile(MIGRATION, "utf8"));

  const as = (caller: Caller, sql: string, params: unknown[], allowDelete: boolean, operation = ""): Promise<Row[]> =>
    pg.transaction(async (tx) => {
      const claims = caller === "anon" ? { role: "anon" } : { role: "authenticated", sub: caller };
      await tx.query(
        `select set_config('request.jwt.claims', $1, true), set_config('storage.allow_delete_query', $2, true),
           set_config('storage.operation', $3, true)`,
        [JSON.stringify(claims), String(allowDelete), operation],
      );
      await tx.exec(`set local role ${claims.role}`);
      return (await tx.query<Row>(sql, params)).rows;
    });

  return {
    admin: async (sql, params = []) => (await pg.query<Row>(sql, params)).rows,
    as: (caller, sql, params = []) => as(caller, sql, params, false),
    asStorage: (caller, sql, params = [], operation) => as(caller, sql, params, true, operation),
    reset: async () => {
      await pg.exec("truncate auth.users, public.cafes, storage.objects cascade");
    },
    close: () => pg.close(),
  };
}

// People. Ana and Ben approved each other through an invite, and so did Ben and Cara. Dev knows nobody. All are private.
export const ANA = "a0000000-0000-4000-8000-000000000001";
export const BEN = "b0000000-0000-4000-8000-000000000002";
export const CARA = "c0000000-0000-4000-8000-000000000003";
export const DEV = "d0000000-0000-4000-8000-000000000004";

export const ANA_COFFEE = "a1000000-0000-4000-8000-000000000001";
export const BEN_COFFEE = "b1000000-0000-4000-8000-000000000002";
export const CARA_COFFEE = "c1000000-0000-4000-8000-000000000003";
export const NEW_COFFEE = "e1000000-0000-4000-8000-000000000005";

export const DENIED = { code: "42501" };
/** An error the migration raises by name. */
export const raises = (message: string) => ({ code: "P0001", message });
export const photoPath = (userId: string, coffeeId: string): string => `${userId}/${coffeeId}.jpg`;
/** The nth of a set of ids that sort in order. */
export const numbered = (n: number): string => `e2000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Calls one of our functions as the Data API would, and returns its value. */
export async function call(db: TestDb, caller: Caller, name: string, ...args: unknown[]): Promise<unknown> {
  const holes = args.map((_, index) => `$${index + 1}`).join(", ");
  const [row] = await db.as(caller, `select public.${name}(${holes}) as value`, args);
  return row?.value;
}

/** For what a function returns as JSON. Reading a missing path gives undefined, so an assertion on it fails. */
export function at(value: unknown, ...path: (string | number)[]): unknown {
  return path.reduce<unknown>(
    (inner, key) => (typeof inner === "object" && inner !== null ? (inner as Record<string, unknown>)[key] : undefined),
    value,
  );
}

export function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error(`Expected a list and got ${JSON.stringify(value)}`);
  return value;
}

export async function count(db: TestDb, from: string): Promise<unknown> {
  return (await db.admin(`select count(*)::int as n from ${from}`))[0]?.n;
}

export interface CoffeeInput {
  id: string;
  drink?: string;
  flavours?: string[];
  verdict?: string;
  note?: string;
  photoPath?: string | null;
  cafe: { id: string } | { placeRef: string | null; name: string; address?: string | null };
}

export async function addCoffee(db: TestDb, caller: Caller, input: CoffeeInput): Promise<Row> {
  const place = "id" in input.cafe ? null : input.cafe;
  const [row] = await db.as(
    caller,
    "select * from public.add_coffee($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
    [
      input.id,
      input.drink ?? "Filter",
      input.flavours ?? ["berry", "floral"],
      input.verdict ?? "back",
      input.note ?? "",
      input.photoPath ?? null,
      "id" in input.cafe ? input.cafe.id : null,
      place?.placeRef ?? null,
      place?.name ?? null,
      place?.address ?? null,
      place && 51.52,
      place && -0.11,
    ],
  );
  if (!row) throw new Error("add_coffee returned nothing");
  return row;
}

/** Puts a coffee in the past, and forgets that its owner's ranking changed today. */
export async function backdate(db: TestDb, coffeeId: string, hadAt: string): Promise<void> {
  await db.admin("update public.coffees set had_at = $2 where id = $1", [coffeeId, hadAt]);
  await db.admin(
    "delete from private.ranking_days d using public.coffees k where k.id = $1 and d.user_id = k.user_id",
    [coffeeId],
  );
}

export async function upload(db: TestDb, userId: string, coffeeId: string): Promise<string> {
  const path = photoPath(userId, coffeeId);
  await db.asStorage(
    userId,
    "insert into storage.objects (bucket_id, name, owner_id) values ('coffee-photos', $1, $2)",
    [path, userId],
  );
  return path;
}

export async function join(
  db: TestDb,
  id: string,
  name: string,
  visibility = "private",
  homeCity: string | null = null,
): Promise<void> {
  await db.admin("insert into auth.users (id) values ($1)", [id]);
  await saveProfile(db, id, name, visibility, homeCity);
}

/** The username is the name in lower case. */
export async function saveProfile(
  db: TestDb,
  id: string,
  name: string,
  visibility: string,
  homeCity: string | null = null,
): Promise<void> {
  await call(db, id, "save_profile", name, name.toLowerCase(), homeCity, visibility);
}

/** Both end up approved. */
export async function befriend(db: TestDb, inviter: string, guest: string): Promise<string> {
  const code = String(await call(db, inviter, "create_invite"));
  await call(db, guest, "accept_invite", code);
  return code;
}

/** Four people, two invites, and one coffee with a photo each at their own cafe. Dev has only a profile. */
export async function seed(db: TestDb): Promise<{ anaCafe: string; benCafe: string; caraCafe: string }> {
  await join(db, ANA, "Ana");
  await join(db, BEN, "Ben");
  await join(db, CARA, "Cara");
  await join(db, DEV, "Dev");
  await befriend(db, ANA, BEN);
  await befriend(db, BEN, CARA);

  const log = async (userId: string, id: string, placeRef: string | null, name: string): Promise<string> => {
    const row = await addCoffee(db, userId, {
      id,
      photoPath: await upload(db, userId, id),
      cafe: { placeRef, name },
    });
    return String(row.cafe_id);
  };
  return {
    anaCafe: await log(ANA, ANA_COFFEE, null, "Ana's kitchen"),
    benCafe: await log(BEN, BEN_COFFEE, "osm:N100", "Kiln Lane Coffee"),
    caraCafe: await log(CARA, CARA_COFFEE, "osm:N200", "Slow Tide"),
  };
}
