import { buildDemoData, type DemoCafe } from "./demo-data";
import { RepoError } from "./errors";
import { FLAVOUR_BY_ID, type FlavourId } from "./flavours";
import { newestFirst } from "./taste";
import {
  DRINKS,
  INVITE_DAYS,
  MAX_ADDRESS,
  MAX_CAFE_NAME,
  MAX_FLAVOURS,
  MAX_NAME,
  MAX_NOTE,
  type AccountExport,
  type Cafe,
  type Coffee,
  type CoffeeEdit,
  type DemoRepository,
  type Drink,
  type InvitePreview,
  type NewCafe,
  type NewCoffee,
  type Profile,
  type Snapshot,
} from "./types";

const VERSION = 1;
const STATE_KEY = `regulars:demo:v${VERSION}`;
/** One entry per photo, so saving a note never rewrites megabytes of pictures. */
const PHOTO_PREFIX = `${STATE_KEY}:photo:`;

const MAX_PLACE_REF = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO_URL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const NAME_FIRST = "Choose a name first, then try again.";

type StoredCoffee = Omit<Coffee, "photoUrl"> & { hasPhoto: boolean };

interface StoredInvite {
  code: string;
  expiresAt: string;
}

interface State {
  version: typeof VERSION;
  /** Sample dates count back from here. */
  startedAt: string;
  /** Null after the account is deleted, until a name is chosen. */
  me: Profile | null;
  friends: Profile[];
  cafes: DemoCafe[];
  coffees: StoredCoffee[];
  /** Mine. The sample invite from someone else lives with the demo data. */
  invites: StoredInvite[];
}

type SignedInState = State & { me: Profile };

// Reading back. Storage can be edited, cut short or left over from an older build.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, min: number, max: number): value is string {
  if (typeof value !== "string") return false;
  // Counted in characters rather than UTF-16 units, as Postgres does.
  const length = [...value].length;
  return length >= min && length <= max;
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isWithin(value: unknown, limit: number): value is number {
  return typeof value === "number" && Math.abs(value) <= limit;
}

function isDrink(value: unknown): value is Drink {
  return DRINKS.some((drink) => drink === value);
}

function isFlavour(value: unknown): value is FlavourId {
  return typeof value === "string" && Object.hasOwn(FLAVOUR_BY_ID, value);
}

function isFlavourList(value: unknown): value is FlavourId[] {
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
  const { id, name } = value;
  return isText(id, 1, MAX_PLACE_REF) && isText(name, 1, MAX_NAME) ? { id, name } : null;
}

function parsePlace(value: unknown): NewCafe | null {
  if (!isRecord(value)) return null;
  const { placeRef, name, address, lat, lng } = value;
  if (placeRef !== null && !isText(placeRef, 1, MAX_PLACE_REF)) return null;
  if (address !== null && !isText(address, 1, MAX_ADDRESS)) return null;
  if (!isText(name, 1, MAX_CAFE_NAME) || !isWithin(lat, 90) || !isWithin(lng, 180)) return null;
  return { placeRef, name, address, lat, lng };
}

function parseCafe(value: unknown): DemoCafe | null {
  const place = parsePlace(value);
  if (!place || !isRecord(value)) return null;
  const { id, createdBy } = value;
  return typeof id === "string" && typeof createdBy === "string" ? { id, ...place, createdBy } : null;
}

function parseCoffee(value: unknown): StoredCoffee | null {
  if (!isRecord(value)) return null;
  const { id, userId, cafeId, drink, flavours, goBack, note, hadAt, hasPhoto } = value;
  if (typeof id !== "string" || typeof userId !== "string" || typeof cafeId !== "string") return null;
  if (!isDrink(drink) || !isFlavourList(flavours) || !isText(note, 0, MAX_NOTE) || !isDate(hadAt)) return null;
  if (typeof goBack !== "boolean" || typeof hasPhoto !== "boolean") return null;
  return { id, userId, cafeId, drink, flavours, goBack, note, hadAt, hasPhoto };
}

function parseInvite(value: unknown): StoredInvite | null {
  if (!isRecord(value)) return null;
  const { code, expiresAt } = value;
  return typeof code === "string" && isDate(expiresAt) ? { code, expiresAt } : null;
}

/** Drops the entries that cannot be read, so one bad coffee does not cost someone the rest. */
function parseList<T>(value: unknown, parse: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = parse(item);
    return parsed === null ? [] : [parsed];
  });
}

/** Null when there is nothing worth keeping. */
function parseState(json: string): State | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.version !== VERSION || !isDate(value.startedAt)) return null;
  const me = value.me === null ? null : parseProfile(value.me);
  if (me === null && value.me !== null) return null;
  return tidy({
    version: VERSION,
    startedAt: value.startedAt,
    me,
    friends: parseList(value.friends, parseProfile),
    cafes: parseList(value.cafes, parseCafe),
    coffees: parseList(value.coffees, parseCoffee),
    invites: parseList(value.invites, parseInvite),
  });
}

/** Keeps only what I may see: my coffees and my friends', and the cafés I added or one of us logged. */
function tidy(state: State): State {
  const people = new Set([state.me, ...state.friends].flatMap((person) => (person ? [person.id] : [])));
  const cafeIds = new Set(state.cafes.map((cafe) => cafe.id));
  const coffees = state.coffees.filter((coffee) => people.has(coffee.userId) && cafeIds.has(coffee.cafeId));
  const logged = new Set(coffees.map((coffee) => coffee.cafeId));
  const cafes = state.cafes.filter((cafe) => cafe.createdBy === state.me?.id || logged.has(cafe.id));
  return { ...state, coffees, cafes };
}

// Checking what screens send. The live database enforces the same limits.

function cleanName(name: string): string {
  const trimmed = name.trim();
  if (!isText(trimmed, 1, MAX_NAME)) {
    throw new RepoError("invalid", `Names need between 1 and ${MAX_NAME} characters. Change it and try again.`);
  }
  return trimmed;
}

function cleanDetails({ drink, flavours, goBack, note }: Omit<CoffeeEdit, "photo">): Omit<CoffeeEdit, "photo"> {
  if (!isDrink(drink)) throw new RepoError("invalid", "That drink is not on the list. Choose another one.");
  if (!isFlavourList(flavours)) {
    throw new RepoError("invalid", `Choose between 1 and ${MAX_FLAVOURS} different flavours, then save again.`);
  }
  if (typeof goBack !== "boolean") {
    throw new RepoError("invalid", "Say whether you'd go back, then save again.");
  }
  const trimmed = note.trim();
  if (!isText(trimmed, 0, MAX_NOTE)) {
    throw new RepoError("invalid", `Notes can be up to ${MAX_NOTE} characters. Shorten it and save again.`);
  }
  return { drink, flavours: [...flavours], goBack, note: trimmed };
}

function cleanPlace(cafe: NewCafe): NewCafe {
  const place = parsePlace({ ...cafe, name: cafe.name.trim(), address: cafe.address?.trim() || null });
  if (!place) {
    throw new RepoError("invalid", "That café is missing a name or a spot on the map. Check both and save again.");
  }
  return place;
}

function isSamePlace(cafe: DemoCafe, place: NewCafe | null): boolean {
  if (!place) return false;
  if (place.placeRef !== null) return cafe.placeRef === place.placeRef;
  return (
    cafe.placeRef === null &&
    cafe.name === place.name &&
    cafe.address === place.address &&
    cafe.lat === place.lat &&
    cafe.lng === place.lng
  );
}

async function photoToUrl(photo: Blob): Promise<string> {
  if (photo.type !== "image/jpeg" || photo.size === 0) {
    throw new RepoError("invalid", "That photo could not be used. Choose another one, or save without it.");
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await photo.arrayBuffer());
  } catch (cause) {
    throw new RepoError("invalid", "That photo could not be read. Choose it again, or save without it.", { cause });
  }
  // In slices, because a call can only take so many arguments.
  const slice = 8192;
  let binary = "";
  for (let start = 0; start < bytes.length; start += slice) {
    binary += String.fromCharCode(...bytes.subarray(start, start + slice));
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

function randomHex(bytes: number): string {
  // crypto.randomUUID is missing on plain http, which is how a phone reaches a laptop's dev server.
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function newId(): string {
  const hex = randomHex(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
}

function toCafe({ id, placeRef, name, address, lat, lng }: DemoCafe): Cafe {
  return { id, placeRef, name, address, lat, lng };
}

function toStored({ id, userId, cafeId, drink, flavours, goBack, note, hadAt }: Coffee): StoredCoffee {
  return { id, userId, cafeId, drink, flavours, goBack, note, hadAt, hasPhoto: false };
}

function isQuotaError(error: unknown): boolean {
  return error instanceof Error && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED");
}

/**
 * The whole app on one device, with sample friends. Every call reads storage afresh, so results are always copies
 * and two open tabs agree. Nothing is awaited between a read and its write, so two saves cannot overwrite each other.
 */
export class DemoRepo implements DemoRepository {
  readonly mode = "demo";
  readonly #storage: Storage;

  constructor(storage: Storage) {
    this.#storage = storage;
  }

  async load(): Promise<Snapshot | null> {
    const { me, friends, cafes, coffees } = this.#read();
    if (!me) return null;
    return {
      me,
      friends,
      cafes: cafes.map(toCafe),
      coffees: coffees.map((coffee) => this.#withPhoto(coffee)).toSorted(newestFirst),
    };
  }

  async setName(name: string): Promise<void> {
    const cleaned = cleanName(name);
    const state = this.#read();
    this.#write({ ...state, me: { id: state.me?.id ?? newId(), name: cleaned } });
  }

  async addCoffee(input: NewCoffee): Promise<{ cafeId: string }> {
    if (!UUID.test(input.id)) {
      throw new RepoError("invalid", "This coffee could not be saved. Start a new one and try again.");
    }
    const id = input.id.toLowerCase();
    const details = cleanDetails(input);
    const place = "id" in input.cafe ? null : cleanPlace(input.cafe);
    const photoUrl = input.photo ? await photoToUrl(input.photo) : null;

    const state = this.#readSignedIn();
    const saved = state.coffees.find((coffee) => coffee.id === id);
    if (saved) {
      const savedAt = state.cafes.find((cafe) => cafe.id === saved.cafeId);
      const sameCafe =
        savedAt !== undefined && ("id" in input.cafe ? savedAt.id === input.cafe.id : isSamePlace(savedAt, place));
      if (saved.userId !== state.me.id || !sameCafe) {
        throw new RepoError("invalid", "This coffee is already saved at another café. Start a new one to log it here.");
      }
      // A retry may carry newer details, because the draft can be edited after a save that seemed to fail.
      Object.assign(saved, details, { hasPhoto: photoUrl !== null });
      this.#writeWithPhoto(state, id, photoUrl);
      return { cafeId: saved.cafeId };
    }

    let cafe: DemoCafe | undefined;
    if (place) {
      const mine = state.cafes.find(
        (row) => row.createdBy === state.me.id && row.placeRef !== null && row.placeRef === place.placeRef,
      );
      cafe = mine ?? { id: newId(), ...place, createdBy: state.me.id };
      if (!mine) state.cafes.push(cafe);
    } else if ("id" in input.cafe) {
      const cafeId = input.cafe.id;
      cafe = state.cafes.find((row) => row.id === cafeId);
    }
    if (!cafe) throw new RepoError("not-found", "That café is no longer on your map. Choose it again.");

    state.coffees.push({
      id,
      userId: state.me.id,
      cafeId: cafe.id,
      ...details,
      hadAt: new Date().toISOString(),
      hasPhoto: photoUrl !== null,
    });
    this.#writeWithPhoto(state, id, photoUrl);
    return { cafeId: cafe.id };
  }

  async updateCoffee(id: string, edit: CoffeeEdit): Promise<void> {
    const details = cleanDetails(edit);
    const photoUrl = edit.photo.kind === "replace" ? await photoToUrl(edit.photo.photo) : null;

    const state = this.#readSignedIn();
    const coffee = state.coffees.find((saved) => saved.id === id && saved.userId === state.me.id);
    if (!coffee) throw new RepoError("not-found", "That coffee has already been deleted. Go back to the map.");
    Object.assign(coffee, details);
    if (edit.photo.kind === "keep") {
      this.#write(state);
      return;
    }
    coffee.hasPhoto = photoUrl !== null;
    this.#writeWithPhoto(state, id, photoUrl);
  }

  /** Deleting twice is a no-op, so a retry is safe. */
  async deleteCoffee(id: string): Promise<void> {
    const state = this.#readSignedIn();
    const coffee = state.coffees.find((saved) => saved.id === id && saved.userId === state.me.id);
    if (!coffee) return;
    this.#write(tidy({ ...state, coffees: state.coffees.filter((saved) => saved !== coffee) }));
    this.#remove(PHOTO_PREFIX + id);
  }

  async createInvite(): Promise<string> {
    const state = this.#readSignedIn();
    const now = Date.now();
    const code = randomHex(16);
    const current = state.invites.filter((invite) => Date.parse(invite.expiresAt) > now);
    const expiresAt = new Date(now + INVITE_DAYS * 86_400_000).toISOString();
    this.#write({ ...state, invites: [...current, { code, expiresAt }] });
    return code;
  }

  async previewInvite(code: string): Promise<InvitePreview> {
    const state = this.#read();
    const mine = state.invites.find((invite) => invite.code === code);
    if (mine) return { status: Date.parse(mine.expiresAt) > Date.now() ? "own" : "invalid" };
    const { invite } = buildDemoData(new Date(state.startedAt));
    if (code !== invite.code) return { status: "invalid" };
    const known = state.friends.some((friend) => friend.id === invite.inviter.id);
    return { status: known ? "already-friends" : "valid", inviterName: invite.inviter.name };
  }

  async acceptInvite(code: string): Promise<void> {
    const preview = await this.previewInvite(code);
    if (preview.status === "invalid") {
      throw new RepoError(
        "invite-invalid",
        "This invite has expired or the link is wrong. Ask your friend for a new one.",
      );
    }
    if (preview.status === "own") {
      throw new RepoError("invite-own", "This is your own invite. Send it to a friend instead.");
    }
    const state = this.#readSignedIn();
    const { invite } = buildDemoData(new Date(state.startedAt));
    if (state.friends.some((friend) => friend.id === invite.inviter.id)) return;
    const known = new Set(state.cafes.map((cafe) => cafe.id));
    this.#write({
      ...state,
      friends: [...state.friends, invite.inviter],
      cafes: [...state.cafes, ...invite.cafes.filter((cafe) => !known.has(cafe.id))],
      coffees: [...state.coffees, ...invite.coffees.map(toStored)],
    });
  }

  /** Also withdraws my open invites, so the person removed cannot return through the link they used. */
  async removeFriend(id: string): Promise<void> {
    const state = this.#readSignedIn();
    this.#write(tidy({ ...state, friends: state.friends.filter((friend) => friend.id !== id), invites: [] }));
  }

  async exportData(): Promise<AccountExport> {
    const { me, friends, cafes, coffees } = this.#readSignedIn();
    const placeById = new Map<string, NewCafe>(
      cafes.map(({ id, placeRef, name, address, lat, lng }) => [id, { placeRef, name, address, lat, lng }]),
    );
    return {
      exportedAt: new Date().toISOString(),
      profile: me,
      friends: friends.map((friend) => friend.name),
      coffees: coffees
        .filter((coffee) => coffee.userId === me.id)
        .map((coffee) => this.#withPhoto(coffee))
        .toSorted(newestFirst)
        .flatMap(({ id, cafeId, drink, flavours, goBack, note, photoUrl, hadAt }) => {
          const cafe = placeById.get(cafeId);
          return cafe ? [{ id, drink, flavours, goBack, note, photoUrl, hadAt, cafe }] : [];
        }),
    };
  }

  async deleteAccount(): Promise<void> {
    this.#start({ me: null, friends: [], cafes: [], coffees: [] });
  }

  async reset(): Promise<void> {
    this.#startWithSamples();
  }

  #startWithSamples(): State {
    const { me, friends, cafes, coffees } = buildDemoData(new Date());
    return this.#start({ me, friends, cafes, coffees: coffees.map(toStored) });
  }

  /** Photos go first, so there is always room for what replaces them. */
  #start(contents: Pick<State, "me" | "friends" | "cafes" | "coffees">): State {
    const state: State = { version: VERSION, startedAt: new Date().toISOString(), ...contents, invites: [] };
    const keys = this.#attempt(() =>
      Array.from({ length: this.#storage.length }, (_, index) => this.#storage.key(index)),
    );
    for (const key of keys) if (key?.startsWith(PHOTO_PREFIX)) this.#remove(key);
    this.#write(state);
    return state;
  }

  #read(): State {
    const json = this.#get(STATE_KEY);
    return (json === null ? null : parseState(json)) ?? this.#startWithSamples();
  }

  #readSignedIn(): SignedInState {
    const state = this.#read();
    if (!state.me) throw new RepoError("invalid", NAME_FIRST);
    return { ...state, me: state.me };
  }

  #withPhoto({ hasPhoto, ...coffee }: StoredCoffee): Coffee {
    const url = hasPhoto ? this.#get(PHOTO_PREFIX + coffee.id) : null;
    return { ...coffee, photoUrl: url !== null && PHOTO_URL.test(url) ? url : null };
  }

  #write(state: State): void {
    this.#set(STATE_KEY, JSON.stringify(state), "Delete a coffee that has a photo, then try again.");
  }

  /** Saves both or neither. A null photo removes the one stored for this coffee. */
  #writeWithPhoto(state: State, id: string, photoUrl: string | null): void {
    const key = PHOTO_PREFIX + id;
    if (photoUrl === null) {
      this.#write(state);
      this.#remove(key);
      return;
    }
    const before = this.#get(key);
    this.#set(key, photoUrl, "Save it without the photo, or delete an older coffee that has one.");
    try {
      this.#write(state);
    } catch (error) {
      if (before === null) this.#remove(key);
      else this.#set(key, before, "Delete a coffee that has a photo, then try again.");
      throw error;
    }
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
