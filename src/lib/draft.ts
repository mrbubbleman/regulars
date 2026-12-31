// The coffee being logged, kept across a refresh. Fields go in localStorage because writing there is immediate.
// The photo goes in IndexedDB, which takes a Blob as it is and leaves the small localStorage allowance alone.
import { FLAVOUR_BY_ID, type FlavourId } from "./flavours";
import {
  DRINKS,
  MAX_ADDRESS,
  MAX_CAFE_NAME,
  MAX_FLAVOURS,
  MAX_NOTE,
  VERDICTS,
  type Cafe,
  type Drink,
  type NewCafe,
  type NewCoffee,
  type Verdict,
} from "./types";

export interface Draft {
  /** Made once, and sent with every attempt to save, so a retry cannot log the coffee twice. */
  id: string;
  /** With an id it is a café already on the map. Without one it is new. */
  cafe: Cafe | NewCafe | null;
  drink: Drink | null;
  flavours: FlavourId[];
  verdict: Verdict | null;
  note: string;
}

export type Missing = "cafe" | "drink" | "flavours" | "verdict";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** crypto.randomUUID is missing on plain http, which is how a phone reaches a laptop on the same network. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}

export function emptyDraft(): Draft {
  return { id: newId(), cafe: null, drink: null, flavours: [], verdict: null, note: "" };
}

export function hasContent(draft: Draft): boolean {
  return (
    draft.cafe !== null ||
    draft.drink !== null ||
    draft.flavours.length > 0 ||
    draft.verdict !== null ||
    draft.note !== ""
  );
}

export function characters(text: string): number {
  // As the database counts them, so an accented letter or a pasted symbol is not charged twice.
  return [...text].length;
}

/** What is still needed, in the order it appears on screen. */
export function missingFrom(draft: Draft): Missing[] {
  const missing: Missing[] = [];
  if (draft.cafe === null) missing.push("cafe");
  if (draft.drink === null) missing.push("drink");
  if (draft.flavours.length === 0) missing.push("flavours");
  if (draft.verdict === null) missing.push("verdict");
  return missing;
}

/** Null until everything needed is there. */
export function toNewCoffee(draft: Draft, photo: Blob | null): NewCoffee | null {
  const { id, cafe, drink, flavours, verdict, note } = draft;
  if (cafe === null || drink === null || flavours.length === 0 || verdict === null) return null;
  return { id, cafe: "id" in cafe ? { id: cafe.id } : cafe, drink, flavours, verdict, note, photo };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isText(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && characters(value) >= min && characters(value) <= max;
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === "number" && Math.abs(value) <= limit;
}

function parseCafe(value: unknown): Cafe | NewCafe | null {
  if (!isRecord(value)) return null;
  const { id, placeRef, name, address, lat, lng } = value;
  if (placeRef !== null && typeof placeRef !== "string") return null;
  if (address !== null && !isText(address, 1, MAX_ADDRESS)) return null;
  if (!isText(name, 1, MAX_CAFE_NAME) || !isCoordinate(lat, 90) || !isCoordinate(lng, 180)) return null;
  const place = { placeRef, name, address, lat, lng };
  return typeof id === "string" ? { id, ...place } : place;
}

/** Drafts from before there were three verdicts say goBack instead, and keep what was chosen. */
function parseVerdict({ verdict, goBack }: Record<string, unknown>): Verdict | null {
  if (typeof goBack === "boolean" && verdict === undefined) return goBack ? "back" : "once";
  return VERDICTS.find((name) => name === verdict) ?? null;
}

/** Storage can be edited or left over from an older build. A field that makes no sense is left blank. */
export function parseDraft(json: string): Draft | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.id !== "string" || !UUID.test(value.id)) return null;
  const flavours = Array.isArray(value.flavours)
    ? value.flavours.filter((id): id is FlavourId => typeof id === "string" && Object.hasOwn(FLAVOUR_BY_ID, id))
    : [];
  return {
    id: value.id,
    cafe: parseCafe(value.cafe),
    drink: DRINKS.find((drink) => drink === value.drink) ?? null,
    flavours: [...new Set(flavours)].slice(0, MAX_FLAVOURS),
    verdict: parseVerdict(value),
    note: isText(value.note, 0, MAX_NOTE) ? value.note : "",
  };
}

/** More than anyone logs while a second tab sits open. */
const SAVED_KEPT = 20;

const DATABASE = "regulars";
const PHOTOS = "draft-photos";

function openPhotos(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PHOTOS);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The photo store did not open."));
    request.onblocked = () => reject(new Error("The photo store is in use by an older tab."));
  });
}

async function withPhotos<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openPhotos();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(PHOTOS, mode);
      const request = action(transaction.objectStore(PHOTOS));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error("The photo was not stored."));
    });
  } finally {
    database.close();
  }
}

/**
 * One person's draft on this device. Drafts are a convenience, so nothing here throws: each method says whether it
 * worked, and the screen warns that a refresh would lose the entry.
 */
export class DraftStore {
  readonly #key: string;

  constructor(userId: string) {
    this.#key = `regulars:draft:v1:${userId}`;
  }

  read(): Draft | null {
    try {
      const json = window.localStorage.getItem(this.#key);
      return json === null ? null : parseDraft(json);
    } catch {
      return null;
    }
  }

  write(draft: Draft): boolean {
    try {
      window.localStorage.setItem(this.#key, JSON.stringify(draft));
      return true;
    } catch {
      return false;
    }
  }

  async readPhoto(draftId: string): Promise<Blob | null> {
    try {
      const stored = await withPhotos<unknown>("readonly", (store) => store.get(this.#key));
      if (!isRecord(stored) || stored.draftId !== draftId) return null;
      return stored.photo instanceof Blob ? stored.photo : null;
    } catch {
      return null;
    }
  }

  async writePhoto(draftId: string, photo: Blob | null): Promise<boolean> {
    try {
      if (photo) await withPhotos("readwrite", (store) => store.put({ draftId, photo }, this.#key));
      else await withPhotos("readwrite", (store) => store.delete(this.#key));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Two tabs can hold the same draft. Once one has saved it, the other has to log a coffee of its own, because sending
   * a used id again would count as a retry and replace the first coffee.
   */
  markSaved(draftId: string): void {
    try {
      const ids = [draftId, ...this.#saved()].slice(0, SAVED_KEPT);
      window.localStorage.setItem(`${this.#key}:saved`, JSON.stringify(ids));
    } catch {
      // Without storage no other tab can have picked up this draft.
    }
  }

  wasSaved(draftId: string): boolean {
    return this.#saved().includes(draftId);
  }

  #saved(): unknown[] {
    try {
      const ids: unknown = JSON.parse(window.localStorage.getItem(`${this.#key}:saved`) ?? "[]");
      return Array.isArray(ids) ? ids : [];
    } catch {
      return [];
    }
  }

  async clear(): Promise<void> {
    try {
      window.localStorage.removeItem(this.#key);
    } catch {
      // Nothing was stored if storage is blocked, so there is nothing to clear.
    }
    await this.writePhoto("", null);
  }
}
