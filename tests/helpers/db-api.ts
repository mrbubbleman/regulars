// SupabaseRepo on top of the test database, through the real supabase-js client.
//
// STUB: the function below stands in for Supabase's Data API and Storage servers, and only for the requests we send.
// It shows that our SQL and our TypeScript agree. It does not show how the real servers behave.
import { createClient } from "@supabase/supabase-js";
import { SupabaseRepo } from "@/lib/supabase-repo";
import { at, list, type TestDb } from "./db";

const API = "https://project.supabase.test";
const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function sessionFor(userId: string): string {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return JSON.stringify({
    access_token: `${base64({ alg: "HS256", typ: "JWT" })}.${base64({ sub: userId, exp: expiresAt })}.c2ln`,
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: userId, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  });
}

async function answer(db: TestDb, userId: string, method: string, url: URL, body: unknown): Promise<unknown> {
  const path = url.pathname;
  const bucketPath = path.replace(/^\/storage\/v1\/object\/coffee-photos\/?/, "");
  if (path.startsWith("/rest/v1/rpc/")) {
    const name = path.slice("/rest/v1/rpc/".length);
    const args = Object.entries(typeof body === "object" && body !== null ? body : {});
    const holes = args.map(([key], index) => `${key} => $${index + 1}`).join(", ");
    const [fn] = await db.admin(
      "select proretset from pg_proc where pronamespace = 'public'::regnamespace and proname = $1",
      [name],
    );
    if (!fn) throw new Error(`There is no function called ${name}`);
    const sql = fn.proretset
      ? `select * from public.${name}(${holes})`
      : `select to_jsonb(public.${name}(${holes})) as value`;
    const rows = await db.as(
      userId,
      sql,
      args.map(([, value]) => value),
    );
    // A function that returns nothing arrives as an empty string from to_jsonb(void).
    return fn.proretset ? rows : rows[0]?.value === "" ? null : rows[0]?.value;
  }
  if (path === "/rest/v1/coffees") {
    const id = url.searchParams.get("id")?.replace("eq.", "");
    if (method === "DELETE") return db.as(userId, "delete from public.coffees where id = $1 returning id", [id]);
    const changes = Object.entries(typeof body === "object" && body !== null ? body : {});
    const sets = changes.map(([key], index) => `${key} = $${index + 2}`).join(", ");
    return db.as(userId, `update public.coffees set ${sets} where id = $1 returning id`, [
      id,
      ...changes.map(([, value]) => value),
    ]);
  }
  if (path === "/storage/v1/object/sign/coffee-photos") {
    const paths = list(at(body, "paths"));
    const found = await db.asStorage(
      userId,
      "select name from storage.objects where name = any ($1)",
      [paths],
      "storage.object.sign_many",
    );
    const names = new Set(found.map((row) => row.name));
    return paths.map((name) =>
      names.has(name)
        ? { path: name, signedURL: `/object/sign/coffee-photos/${String(name)}?token=t`, error: null }
        : { path: name, signedURL: null, error: "not found" },
    );
  }
  if (path === "/storage/v1/object/list/coffee-photos") {
    const files = await db.asStorage(
      userId,
      "select split_part(name, '/', 2) as name, id from storage.objects where starts_with(name, $1)",
      [at(body, "prefix")],
      "storage.object.list",
    );
    return files;
  }
  if (method === "DELETE") {
    return db.asStorage(userId, "delete from storage.objects where name = any ($1) returning name", [
      at(body, "prefixes"),
    ]);
  }
  if (method === "POST" && bucketPath) {
    await db.asStorage(
      userId,
      "insert into storage.objects (bucket_id, name) values ('coffee-photos', $1) on conflict (bucket_id, name) do update set owner_id = null",
      [bucketPath],
    );
    return { Key: bucketPath };
  }
  if (path === "/auth/v1/logout") return null;
  throw new Error(`The stub does not know ${method} ${path}`);
}

export function repoFor(db: TestDb, userId: string): SupabaseRepo {
  const stored = new Map([["sb-project-auth-token", sessionFor(userId)]]);
  const client = createClient(API, "sb_publishable_test", {
    auth: {
      autoRefreshToken: false,
      storage: {
        getItem: (key) => stored.get(key) ?? null,
        setItem: (key, value) => void stored.set(key, value),
        removeItem: (key) => void stored.delete(key),
      },
    },
    db: { retry: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
        try {
          return Response.json(await answer(db, userId, init?.method ?? "GET", url, body));
        } catch (error) {
          const code = at(error, "code");
          if (typeof code !== "string") throw error;
          const status = code === "42501" ? 403 : code === "23503" || code === "23505" ? 409 : 400;
          return Response.json({ code, message: at(error, "message") }, { status });
        }
      },
    },
  });
  return new SupabaseRepo(client);
}
