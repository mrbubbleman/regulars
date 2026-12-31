// The demo's pretend server: everyone's rows in localStorage, checked on the way back in.
import {
  buildDemoData,
  FOLLOW_STATES,
  type DemoCafe,
  type DemoComment,
  type DemoData,
  type DemoFollow,
  type DemoInvite,
} from "./demo-data";
import { RepoError } from "./errors";
import { FLAVOUR_BY_ID, type FlavourId } from "./flavours";
import { settleRankings } from "./ranking";
import {
  DRINKS,
  MAX_ADDRESS,
  MAX_CAFE_NAME,
  MAX_CITY,
  MAX_COMMENT,
  MAX_FLAVOURS,
  MAX_NAME,
  MAX_NOTE,
  USERNAME,
  VERDICTS,
  type Coffee,
  type Like,
  type NewCafe,
  type Profile,
  type Ranking,
  type Want,
} from "./types";

const VERSION = 2;
/** Every version the demo has used. Version 1 had two verdicts and friends, so it is cleared rather than converted. */
const ANY_VERSION = "regulars:demo:";
const STATE_KEY = `${ANY_VERSION}v${VERSION}`;
/** One entry per photo, so saving a note never rewrites megabytes of pictures. */
const PHOTO_PREFIX = `${STATE_KEY}:photo:`;

const MAX_ID = 100;
const PHOTO_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

export type StoredCoffee = Omit<Coffee, "photoUrl"> & { hasPhoto: boolean };

export interface State extends Omit<DemoData, "myId" | "coffees"> {
  version: typeof VERSION;
  /** Null after the account is deleted, until a profile is made. */
  myId: string | null;
  coffees: StoredCoffee[];
  /** People I have blocked. Nobody in the samples blocks me. */
  blocked: string[];
}

// Checking values. Storage can be edited, cut short or left over from an older build.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isText(value: unknown, min: number, max: number): value is string {
  if (typeof value !== "string") return false;
  // Counted in characters rather than UTF-16 units, as Postgres does.
  const length = [...value].length;
  return length >= min && length <= max;
}

function isId(value: unknown): value is string {
  return isText(value, 1, MAX_ID);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isWithin(value: unknown, limit: number): value is number {
  return typeof value === "number" && Math.abs(value) <= limit;
}

export function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return options.some((option) => option === value);
}

function isFlavour(value: unknown): value is FlavourId {
  return typeof value === "string" && Object.hasOwn(FLAVOUR_BY_ID, value);
}

export function isFlavourList(value: unknown): value is FlavourId[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= MAX_FLAVOURS &&
    value.every(isFlavour) &&
    new Set(value).size === value.length
  );
}

function parseProfile(value: unknown): Profile | null {
  if (!isRecord(value)) return null;
  const { id, name, username, homeCity, visibility } = value;
  if (!isId(id) || !isText(name, 1, MAX_NAME) || typeof username !== "string" || !USERNAME.test(username)) return null;
  if (homeCity !== null && !isText(homeCity, 1, MAX_CITY)) return null;
  return isOneOf(["public", "private"], visibility) ? { id, name, username, homeCity, visibility } : null;
}

export function parsePlace(value: unknown): NewCafe | null {
  if (!isRecord(value)) return null;
  const { placeRef, name, address, lat, lng } = value;
  if (placeRef !== null && !isId(placeRef)) return null;
  if (address !== null && !isText(address, 1, MAX_ADDRESS)) return null;
  if (!isText(name, 1, MAX_CAFE_NAME) || !isWithin(lat, 90) || !isWithin(lng, 180)) return null;
  return { placeRef, name, address, lat, lng };
}

function parseCafe(value: unknown): DemoCafe | null {
  const place = parsePlace(value);
  if (!place || !isRecord(value)) return null;
  const { id, createdBy } = value;
  return isId(id) && (createdBy === null || isId(createdBy)) ? { id, ...place, createdBy } : null;
}

function parseCoffee(value: unknown): StoredCoffee | null {
  if (!isRecord(value)) return null;
  const { id, userId, cafeId, drink, flavours, verdict, note, hadAt, hasPhoto } = value;
  if (!isId(id) || !isId(userId) || !isId(cafeId) || !isDate(hadAt) || typeof hasPhoto !== "boolean") return null;
  if (!isOneOf(DRINKS, drink) || !isFlavourList(flavours) || !isText(note, 0, MAX_NOTE)) return null;
  return isOneOf(VERDICTS, verdict) ? { id, userId, cafeId, drink, flavours, verdict, note, hadAt, hasPhoto } : null;
}

function parseRanking(value: unknown): Ranking | null {
  if (!isRecord(value)) return null;
  const { userId, cafeId, verdict, position } = value;
  if (!isId(userId) || !isId(cafeId) || !isOneOf(VERDICTS, verdict)) return null;
  return typeof position === "number" ? { userId, cafeId, verdict, position } : null;
}

function parseFollow(value: unknown): DemoFollow | null {
  if (!isRecord(value)) return null;
  const { from, to, state } = value;
  return isId(from) && isId(to) && from !== to && isOneOf(FOLLOW_STATES, state) ? { from, to, state } : null;
}

function parseWant(value: unknown): Want | null {
  if (!isRecord(value)) return null;
  const { cafeId, addedAt } = value;
  return isId(cafeId) && isDate(addedAt) ? { cafeId, addedAt } : null;
}

function parseLike(value: unknown): Like | null {
  if (!isRecord(value)) return null;
  const { coffeeId, userId } = value;
  return isId(coffeeId) && isId(userId) ? { coffeeId, userId } : null;
}

function parseComment(value: unknown): DemoComment | null {
  if (!isRecord(value)) return null;
  const { id, coffeeId, authorId, text, createdAt } = value;
  if (!isId(id) || !isId(coffeeId) || !isId(authorId) || !isText(text, 1, MAX_COMMENT)) return null;
  return isDate(createdAt) ? { id, coffeeId, authorId, text, createdAt } : null;
}

function parseInvite(value: unknown): DemoInvite | null {
  if (!isRecord(value)) return null;
  const { code, inviterId, expiresAt } = value;
  return isId(code) && isId(inviterId) && isDate(expiresAt) ? { code, inviterId, expiresAt } : null;
}

/** Drops what cannot be read and anything repeated, so one bad entry does not cost someone the rest. */
function parseList<T>(value: unknown, parse: (item: unknown) => T | null, keyOf: (item: T) => string): T[] {
  const items = new Map<string, T>();
  for (const entry of Array.isArray(value) ? value : []) {
    const item = parse(entry);
    if (item !== null && !items.has(keyOf(item))) items.set(keyOf(item), item);
  }
  return [...items.values()];
}

/** Null when there is nothing worth keeping. */
function parseState(json: string): State | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.version !== VERSION) return null;
  const { myId } = value;
  const people = parseList(value.people, parseProfile, ({ id }) => id);
  if (myId !== null && !people.some(({ id }) => id === myId)) return null;
  return tidy({
    version: VERSION,
    myId: myId === null ? null : String(myId),
    people,
    cafes: parseList(value.cafes, parseCafe, ({ id }) => id),
    coffees: parseList(value.coffees, parseCoffee, ({ id }) => id),
    rankings: parseList(value.rankings, parseRanking, ({ userId, cafeId }) => `${userId} ${cafeId}`),
    follows: parseList(value.follows, parseFollow, ({ from, to }) => `${from} ${to}`),
    blocked: parseList(
      value.blocked,
      (id) => (isId(id) ? id : null),
      (id) => id,
    ),
    wants: parseList(value.wants, parseWant, ({ cafeId }) => cafeId),
    likes: parseList(value.likes, parseLike, ({ coffeeId, userId }) => `${coffeeId} ${userId}`),
    comments: parseList(value.comments, parseComment, ({ id }) => id),
    invites: parseList(value.invites, parseInvite, ({ code }) => code),
  });
}

/**
 * What foreign keys and triggers do on a real server: rows go when what they point at goes, a café nobody owns or
 * has logged at is removed, and rankings follow the coffees.
 */
export function tidy(state: State): State {
  const people = new Set(state.people.map(({ id }) => id));
  const known = new Set(state.cafes.map(({ id }) => id));
  const coffees = state.coffees.filter(({ userId, cafeId }) => people.has(userId) && known.has(cafeId));
  const logged = new Set(coffees.map(({ cafeId }) => cafeId));
  const cafes = state.cafes
    .map((cafe) => (cafe.createdBy !== null && !people.has(cafe.createdBy) ? { ...cafe, createdBy: null } : cafe))
    .filter(({ id, createdBy }) => createdBy !== null || logged.has(id));
  const kept = new Set(cafes.map(({ id }) => id));
  const coffeeIds = new Set(coffees.map(({ id }) => id));
  const signedIn = state.myId !== null;
  return {
    ...state,
    coffees,
    cafes,
    rankings: settleRankings(state.rankings, coffees, cafes),
    follows: state.follows.filter(({ from, to }) => people.has(from) && people.has(to)),
    blocked: state.blocked.filter((id) => signedIn && people.has(id)),
    wants: state.wants.filter(({ cafeId }) => signedIn && kept.has(cafeId)),
    likes: state.likes.filter(({ coffeeId, userId }) => coffeeIds.has(coffeeId) && people.has(userId)),
    comments: state.comments.filter(({ coffeeId, authorId }) => coffeeIds.has(coffeeId) && people.has(authorId)),
    invites: state.invites.filter(({ inviterId }) => people.has(inviterId)),
  };
}

function isQuotaError(error: unknown): boolean {
  return error instanceof Error && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED");
}

const MAKE_ROOM = "Delete a coffee that has a photo, then try again.";

export class DemoStore {
  readonly #storage: Storage;

  constructor(storage: Storage) {
    this.#storage = storage;
  }

  /** Read afresh each time, so the result is the caller's to change and two open tabs agree. */
  read(): State {
    const json = this.#get(STATE_KEY);
    return (json === null ? null : parseState(json)) ?? this.startWithSamples();
  }

  /** Clears photos and older versions first, so there is always room for what replaces them. */
  startWithSamples(): State {
    const samples = buildDemoData(new Date());
    const state: State = {
      version: VERSION,
      ...samples,
      coffees: samples.coffees.map(({ id, userId, cafeId, drink, flavours, verdict, note, hadAt }) => ({
        id,
        userId,
        cafeId,
        drink,
        flavours,
        verdict,
        note,
        hadAt,
        hasPhoto: false,
      })),
      blocked: [],
    };
    this.#clear(ANY_VERSION);
    this.write(state);
    return state;
  }

  write(state: State): void {
    this.#set(STATE_KEY, JSON.stringify(state), MAKE_ROOM);
  }

  /** Saves both or neither. A null photo removes the one stored for this coffee. */
  writeWithPhoto(state: State, coffeeId: string, photoUrl: string | null): void {
    const key = PHOTO_PREFIX + coffeeId;
    if (photoUrl === null) {
      this.write(state);
      this.#remove(key);
      return;
    }
    const before = this.#get(key);
    this.#set(key, photoUrl, "Save it without the photo, or delete an older coffee that has one.");
    try {
      this.write(state);
    } catch (error) {
      if (before === null) this.#remove(key);
      else this.#set(key, before, MAKE_ROOM);
      throw error;
    }
  }

  /** Only I can add photos, so this is all of mine. */
  clearPhotos(): void {
    this.#clear(PHOTO_PREFIX);
  }

  withPhoto({ hasPhoto, ...coffee }: StoredCoffee): Coffee {
    const url = hasPhoto ? this.#get(PHOTO_PREFIX + coffee.id) : null;
    return { ...coffee, photoUrl: url !== null && PHOTO_URL.test(url) ? url : null };
  }

  #clear(prefix: string): void {
    const keys = this.#attempt(() =>
      Array.from({ length: this.#storage.length }, (_, index) => this.#storage.key(index)),
    );
    for (const key of keys) if (key?.startsWith(prefix)) this.#remove(key);
  }

  #get(key: string): string | null {
    return this.#attempt(() => this.#storage.getItem(key));
  }

  #remove(key: string): void {
    this.#attempt(() => this.#storage.removeItem(key));
  }

  #set(key: string, value: string, whenFull: string): void {
    try {
      this.#attempt(() => this.#storage.setItem(key, value));
    } catch (error) {
      if (!(error instanceof RepoError) || !isQuotaError(error.cause)) throw error;
      throw new RepoError("storage-full", `This browser has no room left. ${whenFull}`, { cause: error.cause });
    }
  }

  #attempt<T>(action: () => T): T {
    try {
      return action();
    } catch (cause) {
      throw new RepoError("unavailable", "This browser is blocking storage. Allow it for this site, then reload.", {
        cause,
      });
    }
  }
}
