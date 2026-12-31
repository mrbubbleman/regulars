// SupabaseRepo and Auth through the real supabase-js client, with fetch MOCKED. This checks the requests we send and
// what we make of the replies. It does not prove that a real Supabase project answers like this. The policies are
// tested in db*.test.ts.
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { NewCoffee } from "@/lib/types";
import { createSupabase } from "@/lib/supabase-client";
import { toRepoError } from "@/lib/supabase-errors";

const ORIGIN = "https://regulars.test";
const API = "https://project.supabase.test";
const ME = "a0000000-0000-4000-8000-000000000001";
const FRIEND = "b0000000-0000-4000-8000-000000000002";
const COFFEE = "e1000000-0000-4000-8000-000000000005";
const CAFE = "ca000000-0000-4000-8000-000000000001";
const PATH = `${ME}/${COFFEE}.jpg`;

interface Call {
  route: string;
  url: URL;
  body: unknown;
}
type Reply = Response | (() => Response | Promise<Response>);

let calls: Call[];
/** Replies by "METHOD /path". A list is used in order, and its last entry repeats. */
let replies: Record<string, Reply | Reply[]>;

const json =
  (body: unknown, status = 200, headers: HeadersInit = {}) =>
  () =>
    Response.json(body, { status, headers });
const empty = () => new Response(null, { status: 204 });
const offline = () => {
  throw new TypeError("fetch failed");
};
const raised = (message: string) => json({ code: "P0001", message, details: null, hint: null }, 400);

/** Auth only puts the error in "code" alongside this header, which the client checks before reading it. */
const authError = (code: string, status: number) =>
  json({ code, message: "x" }, status, { "x-supabase-api-version": "2024-01-01" });

const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
function session(expiresIn = 3600) {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
  return {
    access_token: `${base64({ alg: "HS256", typ: "JWT" })}.${base64({ sub: ME, exp: expiresAt })}.c2ln`,
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: expiresIn,
    expires_at: expiresAt,
    user: { id: ME, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" },
  };
}

let stored: Map<string, string>;

beforeEach(() => {
  calls = [];
  replies = {};
  stored = new Map([["sb-project-auth-token", JSON.stringify(session())]]);
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  };
  const location = { origin: ORIGIN, href: `${ORIGIN}/` };
  const window = { location, localStorage, addEventListener: () => undefined, removeEventListener: () => undefined };
  vi.stubGlobal("window", window);
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("document", { visibilityState: "hidden", addEventListener: () => undefined });
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const route = `${init?.method ?? "GET"} ${url.pathname}`;
    calls.push({ route, url, body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body });
    const reply = replies[route];
    const next = Array.isArray(reply) ? (reply.length > 1 ? reply.shift() : reply[0]) : reply;
    if (!next) throw new Error(`The test has no reply for ${route}`);
    return typeof next === "function" ? next() : next;
  });
});
afterEach(() => vi.unstubAllGlobals());

const open = () => createSupabase(API, "sb_publishable_test");
const routes = () => calls.map((call) => call.route);
const sent = (route: string) => calls.filter((call) => call.route === route).map((call) => call.body);

const LOAD = "POST /rest/v1/rpc/load";
const COFFEES = "GET /rest/v1/coffees";
const SIGN = "POST /storage/v1/object/sign/coffee-photos";
const UPLOAD = `POST /storage/v1/object/coffee-photos/${PATH}`;
const REMOVE = "DELETE /storage/v1/object/coffee-photos";
const LIST = "POST /storage/v1/object/list/coffee-photos";
const ADD = "POST /rest/v1/rpc/add_coffee";
const LOGOUT = "POST /auth/v1/logout";

const coffeeRow = (change: Record<string, unknown> = {}) => ({
  id: COFFEE,
  user_id: ME,
  cafe_id: CAFE,
  drink: "Filter",
  flavours: ["berry"],
  verdict: "back",
  note: "",
  photo_path: null,
  had_at: "2026-12-30T10:00:00.123456+00:00",
  ...change,
});
const cafeRow = { id: CAFE, place_ref: "osm:N1", name: "Kiln Lane Coffee", address: null, lat: 51.5, lng: -0.1 };
const person = (id: string, name: string) => ({
  id,
  name,
  username: name.toLowerCase(),
  home_city: null,
  visibility: "private",
});
const EMPTY = { cafes: [], coffees: [], rankings: [], likes: [], comments: [] };
const snapshotWith = (coffees: unknown[], change: Record<string, unknown> = {}) => ({
  ...EMPTY,
  me: person(ME, "Ana"),
  people: { following: [person(FRIEND, "Ben")], followers: [], requests: [], requested: [], blocked: [] },
  open: EMPTY,
  wants: [],
  cafes: [cafeRow],
  coffees,
  ...change,
});

describe("load (server mocked)", () => {
  test("maps rows, puts both kinds of follow together newest first, and signs every photo in one request", async () => {
    const older = coffeeRow({
      id: FRIEND,
      user_id: FRIEND,
      had_at: "2026-12-31T00:00:00+00:00",
      photo_path: "b/2.jpg",
    });
    replies[LOAD] = json(
      snapshotWith([coffeeRow({ photo_path: PATH })], { open: { ...EMPTY, cafes: [cafeRow], coffees: [older] } }),
    );
    replies[SIGN] = json([
      { path: "b/2.jpg", signedURL: null, error: "Either the object does not exist or you do not have access to it" },
      { path: PATH, signedURL: `/object/sign/coffee-photos/${PATH}?token=t`, error: null },
    ]);
    const snapshot = await open().repo.load();
    expect(snapshot).toMatchObject({
      me: { id: ME, name: "Ana", username: "ana", homeCity: null },
      following: [{ id: FRIEND, name: "Ben" }],
      cafes: [{ id: CAFE, placeRef: "osm:N1" }],
      coffees: [
        { id: FRIEND, photoUrl: null },
        { id: COFFEE, verdict: "back", hadAt: "2026-12-30T10:00:00.123Z" },
      ],
    });
    expect(snapshot?.cafes).toHaveLength(1);
    expect(snapshot?.coffees[1]?.photoUrl).toBe(`${API}/storage/v1/object/sign/coffee-photos/${PATH}?token=t`);
    expect(sent(SIGN)).toEqual([{ expiresIn: 3600, paths: ["b/2.jpg", PATH] }]);
  });

  test("signs at most 1000 photos in a request", async () => {
    const id = (n: number) => `e1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    replies[LOAD] = json(
      snapshotWith(Array.from({ length: 1001 }, (_, n) => coffeeRow({ id: id(n), photo_path: `${ME}/${id(n)}.jpg` }))),
    );
    replies[SIGN] = json([]);
    expect((await open().repo.load())?.coffees).toHaveLength(1001);
    expect(sent(SIGN)).toHaveLength(2);
  });

  test("returns null before a name is chosen", async () => {
    replies[LOAD] = json(snapshotWith([], { me: null }));
    expect(await open().repo.load()).toBeNull();
  });

  test("still shows coffees when photos cannot be signed", async () => {
    replies[LOAD] = json(snapshotWith([coffeeRow({ photo_path: PATH })]));
    replies[SIGN] = json({ message: "down" }, 500);
    expect((await open().repo.load())?.coffees).toMatchObject([{ id: COFFEE, photoUrl: null }]);
  });

  test.each<[string, unknown]>([
    ["an unknown flavour", snapshotWith([coffeeRow({ flavours: ["metal"] })])],
    ["a missing verdict", snapshotWith([coffeeRow({ verdict: null })])],
    ["a bad date", snapshotWith([coffeeRow({ had_at: "yesterday" })])],
    ["a list that is missing", snapshotWith([], { likes: undefined })],
    ["an unknown visibility", snapshotWith([], { me: { ...person(ME, "Ana"), visibility: "friends" } })],
    [
      "a position below zero",
      snapshotWith([], { rankings: [{ user_id: ME, cafe_id: CAFE, verdict: "back", position: -1 }] }),
    ],
    [
      "a comment without an author",
      snapshotWith([], {
        comments: [{ id: FRIEND, coffee_id: COFFEE, author: null, text: "x", created_at: "2026-12-30T10:00:00Z" }],
      }),
    ],
    ["nothing in it", null],
  ])("refuses a reply with %s", async (_what, reply) => {
    replies[LOAD] = json(reply);
    await expect(open().repo.load()).rejects.toMatchObject({ name: "RepoError", code: "unavailable" });
  });

  test("tells signed out, offline and server trouble apart", async () => {
    replies[LOAD] = json({ code: "PGRST303", message: "JWT expired" }, 401);
    await expect(open().repo.load()).rejects.toMatchObject({ code: "signed-out" });
    replies[LOAD] = offline;
    await expect(open().repo.load()).rejects.toMatchObject({ code: "offline" });
    replies[LOAD] = json({ message: "x" }, 503);
    await expect(open().repo.load()).rejects.toMatchObject({ code: "unavailable" });
    stored.clear();
    await expect(open().repo.load()).rejects.toMatchObject({ code: "signed-out" });
  });
});

describe("addCoffee (server mocked)", () => {
  const input: NewCoffee = {
    id: COFFEE,
    cafe: { placeRef: null, name: " Bench by the canal ", address: " ", lat: 51.5, lng: -0.1 },
    drink: "Filter",
    flavours: ["berry"],
    verdict: "back",
    note: " Lovely ",
    photo: new Blob(["jpeg"], { type: "image/jpeg" }),
  };
  const saved = json([{ cafe_id: CAFE, unused_photo: null, unranked: true }]);

  beforeEach(() => {
    replies[UPLOAD] = json({ Key: PATH, Id: "1" });
    replies[REMOVE] = json([]);
  });

  test("uploads the photo, then saves the coffee and cafe in one call", async () => {
    replies[ADD] = saved;
    expect(await open().repo.addCoffee(input)).toEqual({ cafeId: CAFE, unranked: true });
    expect(routes()).toEqual([UPLOAD, ADD]);
    expect(sent(ADD)).toEqual([
      {
        p_id: COFFEE,
        p_drink: "Filter",
        p_flavours: ["berry"],
        p_verdict: "back",
        p_note: "Lovely",
        p_photo_path: PATH,
        p_cafe_id: null,
        p_place_ref: null,
        p_cafe_name: "Bench by the canal",
        p_address: null,
        p_lat: 51.5,
        p_lng: -0.1,
      },
    ]);
  });

  test("a lost reply keeps the photo, and the retry sends exactly the same thing", async () => {
    replies[ADD] = [offline, saved];
    const { repo } = open();
    await expect(repo.addCoffee(input)).rejects.toMatchObject({ code: "offline" });
    expect(routes()).not.toContain(REMOVE);
    await repo.addCoffee(input);
    expect(sent(ADD)[1]).toEqual(sent(ADD)[0]);
    expect(routes()).toEqual([UPLOAD, ADD, UPLOAD, ADD]);
  });

  test("a refused coffee takes its photo with it", async () => {
    replies[ADD] = raised("cafe-not-found");
    replies[COFFEES] = json([]);
    await expect(open().repo.addCoffee(input)).rejects.toMatchObject({ code: "not-found" });
    expect(sent(REMOVE)).toEqual([{ prefixes: [PATH] }]);
  });

  test("a refused retry leaves the photo of the coffee that was already saved", async () => {
    replies[ADD] = raised("coffee-elsewhere");
    replies[COFFEES] = json([{ id: COFFEE }]);
    await expect(open().repo.addCoffee(input)).rejects.toMatchObject({ code: "invalid" });
    expect(routes()).not.toContain(REMOVE);
  });

  test("a retry without the photo removes the one left from before", async () => {
    replies[ADD] = json([{ cafe_id: CAFE, unused_photo: PATH, unranked: false }]);
    await open().repo.addCoffee({ ...input, photo: null });
    expect(routes()).toEqual([ADD, REMOVE]);
  });

  test("a refused photo stops before anything is saved", async () => {
    replies[UPLOAD] = json({ statusCode: "415", error: "invalid_mime_type", message: "mime type not supported" }, 400);
    await expect(open().repo.addCoffee(input)).rejects.toMatchObject({ code: "invalid", message: /photo/ });
    expect(routes()).toEqual([UPLOAD]);
  });
});

describe("changing and deleting a coffee (server mocked)", () => {
  const PATCH = "PATCH /rest/v1/coffees";
  const DELETE = "DELETE /rest/v1/coffees";
  const edit = { drink: "Latte", flavours: ["nutty"], verdict: "once", note: "" } as const;
  const details = { drink: "Latte", flavours: ["nutty"], verdict: "once", note: "" };
  const save = (photo: Parameters<ReturnType<typeof open>["repo"]["updateCoffee"]>[1]["photo"]) =>
    open().repo.updateCoffee(COFFEE, { ...edit, flavours: [...edit.flavours], photo });

  test("keep, replace and remove each touch only what they should", async () => {
    replies[PATCH] = json([{ id: COFFEE }]);
    replies[UPLOAD] = json({ Key: PATH });
    replies[REMOVE] = json([]);
    await save({ kind: "keep" });
    await save({ kind: "replace", photo: new Blob(["jpeg"], { type: "image/jpeg" }) });
    await save({ kind: "remove" });
    expect(routes()).toEqual([PATCH, UPLOAD, PATCH, REMOVE, PATCH]);
    expect(sent(PATCH)).toEqual([details, { ...details, photo_path: PATH }, { ...details, photo_path: null }]);
  });

  test("a coffee that has gone is reported, and the new photo does not linger", async () => {
    replies[PATCH] = json([]);
    replies[UPLOAD] = json({ Key: PATH });
    replies[REMOVE] = json([]);
    await expect(save({ kind: "replace", photo: new Blob(["x"]) })).rejects.toMatchObject({ code: "not-found" });
    expect(routes()).toEqual([UPLOAD, PATCH, REMOVE]);
  });

  test("deleting removes the photo first, and stops if that fails", async () => {
    replies[REMOVE] = [offline, json([])];
    replies[DELETE] = empty;
    const { repo } = open();
    await expect(repo.deleteCoffee(COFFEE)).rejects.toMatchObject({ code: "offline" });
    expect(routes()).toEqual([REMOVE]);
    await repo.deleteCoffee(COFFEE);
    expect(routes()).toEqual([REMOVE, REMOVE, DELETE]);
  });
});

describe("invites and names (server mocked)", () => {
  test("previews map to the contract", async () => {
    replies["POST /rest/v1/rpc/preview_invite"] = [
      json([{ status: "valid", inviter_name: "Ben" }]),
      json([{ status: "invalid", inviter_name: null }]),
      json([{ status: "valid", inviter_name: null }]),
    ];
    const { repo } = open();
    expect(await repo.previewInvite("x")).toEqual({ status: "valid", inviterName: "Ben" });
    expect(await repo.previewInvite("x")).toEqual({ status: "invalid" });
    await expect(repo.previewInvite("x")).rejects.toMatchObject({ code: "unavailable" });
  });

  test.each(["invite-invalid", "invite-own"])("accepting can fail with %s", async (code) => {
    replies["POST /rest/v1/rpc/accept_invite"] = raised(code);
    await expect(open().repo.acceptInvite("x")).rejects.toMatchObject({ name: "RepoError", code });
  });

  test("a name the database refuses, and a deleted account, are explained", async () => {
    replies["POST /rest/v1/rpc/save_profile"] = [
      json({ code: "23514", message: "violates check constraint" }, 400),
      json({ code: "23503", message: "violates foreign key constraint" }, 409),
    ];
    const { repo } = open();
    const edit = { name: "", username: "ana", homeCity: null, visibility: "private" } as const;
    await expect(repo.saveProfile(edit)).rejects.toMatchObject({ code: "invalid", message: /up to 40/ });
    await expect(repo.saveProfile({ ...edit, name: "Ghost" })).rejects.toMatchObject({ code: "signed-out" });
  });
});

test("photo links in an export last a day (server mocked)", async () => {
  replies[LOAD] = json(snapshotWith([coffeeRow({ photo_path: PATH })]));
  replies["POST /rest/v1/rpc/my_comments"] = json([]);
  replies[SIGN] = json([{ path: PATH, signedURL: "/x?token=t", error: null }]);
  expect((await open().repo.exportData()).coffees).toHaveLength(1);
  expect(sent(SIGN)).toMatchObject([{ expiresIn: 86400 }]);
});

test("every error the migration raises by name has its own message, except one the app never shows", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261230224925_init.sql", import.meta.url), "utf8");
  const names = new Set([...sql.matchAll(/raise exception '([a-z-]+)'/g)].map((match) => match[1] ?? ""));
  expect(names.size).toBeGreaterThan(12);
  const plain = toRepoError({ code: "P0001", status: 400, message: "anything else" }, "x").message;
  const unexplained = [...names].filter(
    (message) => toRepoError({ code: "P0001", status: 400, message }, "x").message === plain,
  );
  expect(unexplained).toEqual(["photos-remain"]);
});

describe("deleteAccount (server mocked)", () => {
  const DELETE_ACCOUNT = "POST /rest/v1/rpc/delete_account";
  const file = (n: number) => ({ name: `${n}.jpg`, id: String(n) });

  test("removes every photo, then the account, then this device's session", async () => {
    replies[LIST] = [json([file(1), file(2)]), json([file(3)]), json([])];
    replies[REMOVE] = json([file(1)]);
    replies[DELETE_ACCOUNT] = empty;
    replies[LOGOUT] = authError("user_not_found", 403);
    await open().repo.deleteAccount();
    expect(sent(REMOVE)).toEqual([{ prefixes: [`${ME}/1.jpg`, `${ME}/2.jpg`] }, { prefixes: [`${ME}/3.jpg`] }]);
    expect(routes().slice(-2)).toEqual([DELETE_ACCOUNT, LOGOUT]);
    expect(stored.size).toBe(0);
  });

  test("stopping half way keeps the session, and trying again finishes", async () => {
    replies[LIST] = [json([file(1)]), json([])];
    replies[REMOVE] = json([file(1)]);
    replies[DELETE_ACCOUNT] = [offline, empty];
    replies[LOGOUT] = empty;
    const { repo } = open();
    await expect(repo.deleteAccount()).rejects.toMatchObject({ code: "offline", message: /photos are deleted/ });
    expect(stored.size).toBe(1);
    await repo.deleteAccount();
    expect(stored.size).toBe(0);
  });

  test("does not touch the account when photos will not go", async () => {
    replies[LIST] = json([file(1)]);
    replies[REMOVE] = json([]);
    await expect(open().repo.deleteAccount()).rejects.toMatchObject({ code: "unavailable" });
    expect(routes()).not.toContain(DELETE_ACCOUNT);
  });
});

describe("auth (server mocked)", () => {
  const OTP = "POST /auth/v1/otp";
  const redirect = () => calls.find((call) => call.route === OTP)?.url.searchParams.get("redirect_to");

  test("the email request uses no PKCE challenge, so its link works in any browser", async () => {
    replies[OTP] = json({});
    await open().auth.sendEmail(" ana@example.com ", "/join/abc");
    expect(redirect()).toBe(`${ORIGIN}/join/abc`);
    expect(sent(OTP)).toMatchObject([{ email: "ana@example.com", code_challenge: null }]);
  });

  test.each([
    ["https://evil.test/", "/"],
    ["//evil.test/x", "/"],
    ["/\\evil.test", "/"],
    ["javascript:alert(1)", "/"],
    ["join/abc", "/"],
    ["", "/"],
    ["/add?cafe=osm%3AN1#x", "/add?cafe=osm%3AN1"],
  ])("returnTo %j becomes %j", async (returnTo, path) => {
    replies[OTP] = json({});
    await open().auth.sendEmail("ana@example.com", returnTo);
    expect(redirect()).toBe(ORIGIN + path);
  });

  test.each([
    [429, "over_email_send_rate_limit", "rate-limited"],
    [400, "email_address_not_authorized", "unavailable"],
    [400, "email_address_invalid", "invalid"],
  ])("a %i %s becomes %s", async (status, code, expected) => {
    replies[OTP] = authError(code, status);
    await expect(open().auth.sendEmail("ana@example.com", "/")).rejects.toMatchObject({ code: expected });
  });

  test("a 6-digit code signs in, and a wrong one says so", async () => {
    replies["POST /auth/v1/verify"] = [authError("otp_expired", 403), json(session())];
    const { auth } = open();
    await expect(auth.verifyCode("ana@example.com", "12345")).rejects.toMatchObject({ code: "invalid" });
    expect(calls).toHaveLength(0);
    await expect(auth.verifyCode("ana@example.com", "123456")).rejects.toMatchObject({ code: "invalid" });
    await auth.verifyCode("ana@example.com", "123 456");
    expect(sent("POST /auth/v1/verify")).toMatchObject([{ token: "123456" }, { token: "123456", type: "email" }]);
  });

  test("subscribers hear the current state once, then each change, and nothing after leaving", async () => {
    replies[LOGOUT] = empty;
    const { auth } = open();
    const heard = vi.fn();
    const leave = auth.subscribe(heard);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledWith({ userId: ME }));
    await auth.signOut();
    await vi.waitFor(() => expect(heard).toHaveBeenLastCalledWith(null));
    expect(heard).toHaveBeenCalledTimes(2);
    leave();
    replies["POST /auth/v1/verify"] = json(session());
    await auth.verifyCode("ana@example.com", "123456");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(heard).toHaveBeenCalledTimes(2);
  });

  test("signing out works offline", async () => {
    replies[LOGOUT] = offline;
    await open().auth.signOut();
    expect(stored.size).toBe(0);
  });
});
