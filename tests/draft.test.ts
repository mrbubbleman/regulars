import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DraftStore, emptyDraft, hasContent, missingFrom, parseDraft, toNewCoffee, type Draft } from "@/lib/draft";
import type { Cafe, NewCafe } from "@/lib/types";

const cafe: Cafe = { id: "c1", placeRef: "osm:N1", name: "Tidewheel", address: null, lat: 51.4, lng: -2.6 };
const place: NewCafe = { placeRef: null, name: "Bench by the lock", address: "Welsh Back", lat: 51.4, lng: -2.6 };
const full = (changes: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(),
  cafe,
  drink: "Filter",
  flavours: ["berry", "citrus"],
  verdict: "once",
  note: "Loud.",
  ...changes,
});

function memoryStorage(setItem?: () => void): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    getItem: (key) => items.get(key) ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: setItem ?? ((key, value) => void items.set(key, value)),
  };
}

describe("a new draft", () => {
  it("has a valid, unique id and nothing in it", () => {
    const draft = emptyDraft();
    expect(draft.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(emptyDraft().id).not.toBe(draft.id);
    expect(hasContent(draft)).toBe(false);
  });

  it("names everything still needed, in screen order", () => {
    expect(missingFrom(emptyDraft())).toEqual(["cafe", "drink", "flavours", "verdict"]);
    expect(missingFrom(full())).toEqual([]);
    expect(missingFrom(full({ verdict: null }))).toEqual(["verdict"]);
  });
});

describe("turning a draft into a coffee", () => {
  it("is refused while something is missing", () => {
    expect(toNewCoffee(full({ flavours: [] }), null)).toBeNull();
  });

  it("sends the same id each time, so a retry is one coffee", () => {
    const draft = full();
    expect(toNewCoffee(draft, null)?.id).toBe(draft.id);
    expect(toNewCoffee({ ...draft, note: "Louder." }, null)?.id).toBe(draft.id);
  });

  it("refers to a known café by id and describes a new one", () => {
    expect(toNewCoffee(full(), null)?.cafe).toEqual({ id: "c1" });
    expect(toNewCoffee(full({ cafe: place }), null)?.cafe).toEqual(place);
  });
});

describe("reading a stored draft", () => {
  it("gives back what was written", () => {
    for (const draft of [full(), full({ cafe: place }), emptyDraft()]) {
      expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
    }
  });

  it("blanks the fields that make no sense and keeps the rest", () => {
    const broken = {
      ...full(),
      cafe: { ...cafe, lat: 900 },
      drink: "Tea",
      flavours: ["berry", "berry", "petrol", "toString", "nutty", "smoky", "earthy", "spicy"],
      verdict: "yes",
      note: "x".repeat(281),
    };
    const read = parseDraft(JSON.stringify(broken));
    expect(read).toEqual({
      id: broken.id,
      cafe: null,
      drink: null,
      flavours: ["berry", "nutty", "smoky", "earthy"],
      verdict: null,
      note: "",
    });
  });

  it.each([
    [true, "back"],
    [false, "once"],
    [null, null],
  ])("reads a draft from before there were three verdicts, where goBack was %j", (goBack, verdict) => {
    const old: Partial<Draft> = full();
    delete old.verdict;
    expect(parseDraft(JSON.stringify({ ...old, goBack }))).toEqual({ ...old, verdict });
  });

  it.each(["", "null", "[]", "{", '{"id":"nope"}'])("starts afresh from %j", (json) => {
    expect(parseDraft(json)).toBeNull();
  });
});

describe("the draft store", () => {
  beforeEach(() => vi.stubGlobal("window", { localStorage: memoryStorage() }));
  afterEach(() => vi.unstubAllGlobals());

  it("keeps one draft per person", () => {
    const draft = full();
    expect(new DraftStore("jess").write(draft)).toBe(true);
    expect(new DraftStore("jess").read()).toEqual(draft);
    expect(new DraftStore("tom").read()).toBeNull();
  });

  it("remembers which drafts became coffees, so a second tab does not send the same id", async () => {
    const [mine, next] = [full(), full()];
    const store = new DraftStore("jess");
    store.markSaved(mine.id);
    store.markSaved(next.id);
    await store.clear();
    const otherTab = new DraftStore("jess");
    expect(otherTab.wasSaved(mine.id)).toBe(true);
    expect(otherTab.wasSaved(next.id)).toBe(true);
    expect(otherTab.wasSaved(full().id)).toBe(false);
    expect(new DraftStore("tom").wasSaved(mine.id)).toBe(false);
  });

  it("says so when the browser has no room", () => {
    const refuse = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    vi.stubGlobal("window", { localStorage: memoryStorage(refuse) });
    expect(new DraftStore("jess").write(full())).toBe(false);
  });

  it("does not throw when storage is blocked or photos cannot be stored", async () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new DOMException("blocked", "SecurityError");
      },
    });
    const store = new DraftStore("jess");
    expect(store.read()).toBeNull();
    expect(store.write(full())).toBe(false);
    store.markSaved("any");
    expect(store.wasSaved("any")).toBe(false);
    expect(await store.readPhoto("any")).toBeNull();
    expect(await store.writePhoto("any", new Blob(["x"]))).toBe(false);
    await expect(store.clear()).resolves.toBeUndefined();
  });
});
