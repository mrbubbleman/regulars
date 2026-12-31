// Rankings follow the latest coffee at each cafe and never have gaps. PGlite over a stub: see tests/helpers/db.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  addCoffee,
  ANA,
  befriend,
  BEN,
  call,
  count,
  DEV,
  join,
  numbered,
  openTestDb,
  raises,
  type TestDb,
} from "./helpers/db";

let db: TestDb;

beforeAll(async () => {
  db = await openTestDb();
}, 60_000);
beforeEach(async () => {
  await db.reset();
  await join(db, ANA, "Ana");
  await join(db, BEN, "Ben");
  await befriend(db, ANA, BEN);
});
afterAll(() => db.close());

const ref = (n: number) => `osm:N${n}`;
let nextId = 0;
const log = async (cafe: number, verdict: string) => {
  const id = numbered((nextId += 1));
  const row = await addCoffee(db, ANA, { id, verdict, cafe: { placeRef: ref(cafe), name: `Place ${cafe}` } });
  return { id, cafeId: String(row.cafe_id), unranked: row.unranked };
};
/** The cafes in one of Ana's lists, best first. Fails if positions are not 0, 1, 2 and so on. */
const listed = async (verdict: string): Promise<number[]> => {
  const rows = await db.admin(
    "select place_key, position from public.rankings where user_id = $1 and verdict = $2 order by position",
    [ANA, verdict],
  );
  expect(rows.map((row) => row.position)).toEqual(rows.map((_, index) => index));
  return rows.map((row) => Number(String(row.place_key).slice(5)));
};
const cafeId = async (cafe: number) =>
  String(
    (await db.admin("select id from public.cafes where place_ref = $1 and created_by = $2", [ref(cafe), ANA]))[0]?.id,
  );
const move = async (cafe: number, position: number) => call(db, ANA, "rank_cafe", await cafeId(cafe), position);

describe("where a new cafe goes", () => {
  test.each([
    [0, 0],
    [1, 0],
    [2, 1],
    [3, 1],
    [5, 2],
  ])("with %i others it goes to position %i, which is floor(n / 2)", async (others, position) => {
    for (let cafe = 1; cafe <= others; cafe += 1) await log(cafe, "fine");
    // Another verdict's list has no say in it.
    await log(50, "back");
    await log(99, "fine");
    expect((await listed("fine")).indexOf(99)).toBe(position);
    expect(position).toBe(Math.floor(others / 2));
  });

  test("unranked is true for a new cafe and a changed verdict, and false for the same again", async () => {
    expect((await log(1, "back")).unranked).toBe(true);
    expect((await log(1, "back")).unranked).toBe(false);
    expect((await log(1, "once")).unranked).toBe(true);
    expect(await listed("back")).toEqual([]);
    expect(await listed("once")).toEqual([1]);
  });

  test("a retry after a lost reply gives the same answer and moves nothing", async () => {
    await log(1, "back");
    await log(2, "back");
    const again = { id: numbered(9000), verdict: "back", cafe: { placeRef: ref(3), name: "Place 3" } };
    const first = await addCoffee(db, ANA, again);
    await move(3, 0);
    const before = await listed("back");
    expect(await addCoffee(db, ANA, again)).toEqual(first);
    expect(first.unranked).toBe(true);
    expect(await listed("back")).toEqual(before);
    expect((await addCoffee(db, ANA, { ...again, verdict: "once" })).unranked).toBe(true);
    expect(await listed("once")).toEqual([3]);
  });
});

describe("following the latest coffee", () => {
  const edit = (id: string, verdict: string) =>
    db.as(ANA, "update public.coffees set verdict = $2 where id = $1", [id, verdict]);
  const remove = (id: string) => db.as(ANA, "delete from public.coffees where id = $1", [id]);

  test("editing or deleting an older coffee changes nothing", async () => {
    const older = await log(1, "fine");
    await log(1, "back");
    await log(2, "back");
    const before = await listed("back");
    await edit(older.id, "once");
    await remove(older.id);
    expect(await listed("back")).toEqual(before);
    expect(await listed("once")).toEqual([]);
  });

  test("editing or deleting the latest moves the cafe, and deleting the last takes it off", async () => {
    const first = await log(1, "fine");
    const second = await log(1, "back");
    await edit(second.id, "once");
    expect(await listed("once")).toEqual([1]);
    await remove(second.id);
    expect(await listed("fine")).toEqual([1]);
    await remove(first.id);
    expect(await count(db, `public.rankings where user_id = '${ANA}'`)).toBe(0);
  });

  test("two rows of the same cafe share one ranking, which points at the latest coffee's row", async () => {
    const mine = await log(1, "back");
    const bens = await addCoffee(db, BEN, { id: numbered(9100), cafe: { placeRef: ref(1), name: "Same place" } });
    // Straight into the table, which policies allow, so the ranking cannot rely on add_coffee.
    await db.as(
      ANA,
      `insert into public.coffees (id, user_id, cafe_id, drink, flavours, verdict)
       values ($1, $2, $3, 'Latte', '{nutty}', 'fine')`,
      [numbered(9101), ANA, bens.cafe_id],
    );
    const ranked = () => db.admin("select cafe_id, verdict from public.rankings where user_id = $1", [ANA]);
    expect(await ranked()).toEqual([{ cafe_id: bens.cafe_id, verdict: "fine" }]);
    await edit(numbered(9101), "back");
    expect(await ranked()).toEqual([{ cafe_id: bens.cafe_id, verdict: "back" }]);
    await remove(numbered(9101));
    expect(await ranked()).toEqual([{ cafe_id: mine.cafeId, verdict: "back" }]);
  });
});

describe("rank_cafe", () => {
  beforeEach(async () => {
    for (const cafe of [1, 2, 3, 4]) {
      await log(cafe, "back");
      await move(cafe, 100);
    }
  });

  test.each([
    [1, 2, [2, 3, 1, 4]],
    [4, 0, [4, 1, 2, 3]],
    [2, 1, [1, 2, 3, 4]],
    [1, 2147483647, [2, 3, 4, 1]],
    [3, -5, [3, 1, 2, 4]],
  ])("moving %i to %i gives %j", async (cafe, position, expected) => {
    await move(cafe, position);
    expect(await listed("back")).toEqual(expected);
  });

  test("works through a friend's row of the same cafe", async () => {
    const bens = await addCoffee(db, BEN, { id: numbered(9200), cafe: { placeRef: ref(4), name: "Same place" } });
    await call(db, ANA, "rank_cafe", bens.cafe_id, 0);
    expect(await listed("back")).toEqual([4, 1, 2, 3]);
  });

  test("only ever moves my own, and says when a cafe is not in my ranking", async () => {
    await join(db, DEV, "Dev");
    const id = await cafeId(1);
    for (const caller of [BEN, DEV]) {
      await expect(call(db, caller, "rank_cafe", id, 3)).rejects.toMatchObject(raises("not-ranked"));
    }
    await expect(call(db, ANA, "rank_cafe", ANA, 0)).rejects.toMatchObject(raises("not-ranked"));
    expect(await listed("back")).toEqual([1, 2, 3, 4]);
  });
});

test("200 random changes agree with a simple model", async () => {
  // A fixed sequence, so that a failure can be repeated.
  let state = 20261230;
  const pick = (below: number) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * below);
  };
  const verdicts = ["back", "fine", "once"] as const;
  const lists: Record<string, number[]> = { back: [], fine: [], once: [] };
  let coffees: { id: string; cafe: number; verdict: string }[] = [];
  const settle = (cafe: number) => {
    const latest = coffees.findLast((coffee) => coffee.cafe === cafe)?.verdict;
    const current = verdicts.find((verdict) => lists[verdict]?.includes(cafe));
    if (latest === current) return;
    if (current) lists[current] = (lists[current] ?? []).filter((other) => other !== cafe);
    const target = latest && lists[latest];
    if (target) target.splice(Math.floor(target.length / 2), 0, cafe);
  };

  for (let step = 0; step < 200; step += 1) {
    const verdict = verdicts[pick(3)] ?? "back";
    const coffee = coffees[pick(coffees.length)];
    const kind = pick(5);
    if (kind <= 1 || !coffee) {
      const cafe = pick(8) + 1;
      const { id } = await log(cafe, verdict);
      coffees.push({ id, cafe, verdict });
      settle(cafe);
    } else if (kind === 2) {
      await db.as(ANA, "update public.coffees set verdict = $2 where id = $1", [coffee.id, verdict]);
      coffee.verdict = verdict;
      settle(coffee.cafe);
    } else if (kind === 3) {
      await db.as(ANA, "delete from public.coffees where id = $1", [coffee.id]);
      coffees = coffees.filter((other) => other !== coffee);
      settle(coffee.cafe);
    } else {
      const target = Object.values(lists).find((cafes) => cafes.includes(coffee.cafe)) ?? [];
      const position = pick(10);
      await move(coffee.cafe, position);
      target.splice(target.indexOf(coffee.cafe), 1);
      target.splice(position, 0, coffee.cafe);
    }
    for (const each of verdicts) expect(await listed(each), `step ${step}`).toEqual(lists[each]);
  }
}, 60_000);
