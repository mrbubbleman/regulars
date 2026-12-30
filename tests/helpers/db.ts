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
 * protect_delete is copied from Supabase Storage, which blocks deleting files with SQL.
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

export interface TestDb {
  /** Runs as the owner, past every policy. For setting up and for checking what is really stored. */
  admin(sql: string, params?: unknown[]): Promise<Row[]>;
  /** Runs one statement in its own transaction as the Data API would for this caller. */
  as(caller: Caller, sql: string, params?: unknown[]): Promise<Row[]>;
  /** As above, through the Storage API, which may delete from storage.objects where policies allow. */
  asStorage(caller: Caller, sql: string, params?: unknown[]): Promise<Row[]>;
  /** Empties every table but keeps the schema and the bucket. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

export async function openTestDb(): Promise<TestDb> {
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  await pg.exec(await readFile(MIGRATION, "utf8"));

  const as = (caller: Caller, sql: string, params: unknown[], allowDelete: boolean): Promise<Row[]> =>
    pg.transaction(async (tx) => {
      const claims = caller === "anon" ? { role: "anon" } : { role: "authenticated", sub: caller };
      await tx.query(
        "select set_config('request.jwt.claims', $1, true), set_config('storage.allow_delete_query', $2, true)",
        [JSON.stringify(claims), String(allowDelete)],
      );
      await tx.exec(`set local role ${claims.role}`);
      return (await tx.query<Row>(sql, params)).rows;
    });

  return {
    admin: async (sql, params = []) => (await pg.query<Row>(sql, params)).rows,
    as: (caller, sql, params = []) => as(caller, sql, params, false),
    asStorage: (caller, sql, params = []) => as(caller, sql, params, true),
    reset: async () => {
      await pg.exec("truncate auth.users, public.cafes, storage.objects cascade");
    },
    close: () => pg.close(),
  };
}

// People. Ana and Ben are friends, Ben and Cara are friends, and Dev knows nobody.
export const ANA = "a0000000-0000-4000-8000-000000000001";
export const BEN = "b0000000-0000-4000-8000-000000000002";
export const CARA = "c0000000-0000-4000-8000-000000000003";
export const DEV = "d0000000-0000-4000-8000-000000000004";

export const ANA_COFFEE = "a1000000-0000-4000-8000-000000000001";
export const BEN_COFFEE = "b1000000-0000-4000-8000-000000000002";
export const CARA_COFFEE = "c1000000-0000-4000-8000-000000000003";
export const NEW_COFFEE = "e1000000-0000-4000-8000-000000000005";

export const photoPath = (userId: string, coffeeId: string): string => `${userId}/${coffeeId}.jpg`;

export interface CoffeeInput {
  id: string;
  drink?: string;
  flavours?: string[];
  goBack?: boolean;
  note?: string;
  photoPath?: string | null;
  cafe: { id: string } | { placeRef: string | null; name: string; address?: string | null };
}

export async function addCoffee(db: TestDb, caller: Caller, input: CoffeeInput): Promise<Row> {
  const isNew = !("id" in input.cafe);
  const place = "id" in input.cafe ? null : input.cafe;
  const [row] = await db.as(
    caller,
    "select * from public.add_coffee($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)",
    [
      input.id,
      input.drink ?? "Filter",
      input.flavours ?? ["berry", "floral"],
      input.goBack ?? true,
      input.note ?? "",
      input.photoPath ?? null,
      "id" in input.cafe ? input.cafe.id : null,
      place?.placeRef ?? null,
      place?.name ?? null,
      place?.address ?? null,
      isNew ? 51.52 : null,
      isNew ? -0.11 : null,
    ],
  );
  if (!row) throw new Error("add_coffee returned nothing");
  return row;
}

export async function befriend(db: TestDb, inviter: string, guest: string): Promise<string> {
  const [row] = await db.as(inviter, "select public.create_invite() as code");
  const code = String(row?.code);
  await db.as(guest, "select public.accept_invite($1)", [code]);
  return code;
}

/** Four people, two friendships, and one coffee with a photo each at their own cafe. Dev has only a profile. */
export async function seed(db: TestDb): Promise<{ anaCafe: string; benCafe: string; caraCafe: string }> {
  for (const [id, name] of [
    [ANA, "Ana"],
    [BEN, "Ben"],
    [CARA, "Cara"],
    [DEV, "Dev"],
  ] as const) {
    await db.admin("insert into auth.users (id) values ($1)", [id]);
    await db.as(id, "select public.set_name($1)", [name]);
  }
  await befriend(db, ANA, BEN);
  await befriend(db, BEN, CARA);

  const log = async (userId: string, id: string, placeRef: string | null, name: string): Promise<string> => {
    const path = photoPath(userId, id);
    await db.asStorage(
      userId,
      "insert into storage.objects (bucket_id, name, owner_id) values ('coffee-photos', $1, $2)",
      [path, userId],
    );
    const row = await addCoffee(db, userId, { id, photoPath: path, cafe: { placeRef, name } });
    return String(row.cafe_id);
  };
  return {
    anaCafe: await log(ANA, ANA_COFFEE, null, "Ana's kitchen"),
    benCafe: await log(BEN, BEN_COFFEE, "osm:N100", "Kiln Lane Coffee"),
    caraCafe: await log(CARA, CARA_COFFEE, "osm:N200", "Slow Tide"),
  };
}
