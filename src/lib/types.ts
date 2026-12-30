// Shared contract, frozen after Phase 0. Changes go through the tech lead and are announced in docs/TEAM.md.
import type { FlavourId } from "./flavours";

export const DRINKS = [
  "Espresso",
  "Filter",
  "Flat white",
  "Latte",
  "Cappuccino",
  "Cortado",
  "Cold brew",
  "Something else",
] as const;
export type Drink = (typeof DRINKS)[number];

export const MAX_FLAVOURS = 4;
export const MAX_NOTE = 280;
export const MAX_NAME = 40;
export const MAX_CAFE_NAME = 80;
export const MAX_ADDRESS = 200;
export const INVITE_DAYS = 14;

export interface Profile {
  id: string;
  name: string;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Cafe extends LatLng {
  id: string;
  /** OpenStreetMap reference such as "osm:N123". Null for places added by hand. */
  placeRef: string | null;
  name: string;
  address: string | null;
}

export interface Coffee {
  id: string;
  userId: string;
  cafeId: string;
  drink: Drink;
  /** 1 to MAX_FLAVOURS, no repeats. */
  flavours: FlavourId[];
  goBack: boolean;
  /** Empty string when there is no note. */
  note: string;
  photoUrl: string | null;
  /** ISO timestamp */
  hadAt: string;
}

/** Everything the signed-in person may see. Coffees are newest first. */
export interface Snapshot {
  me: Profile;
  friends: Profile[];
  cafes: Cafe[];
  coffees: Coffee[];
}

export type NewCafe = Omit<Cafe, "id">;

export interface NewCoffee {
  /** UUID made when the draft starts. Saving the same id twice stores one coffee, so a retry is safe. */
  id: string;
  /** An existing cafe id, or a new place to create. */
  cafe: { id: string } | NewCafe;
  drink: Drink;
  flavours: FlavourId[];
  goBack: boolean;
  note: string;
  /** Already resized and re-encoded as JPEG, so it carries no EXIF. */
  photo: Blob | null;
}

export type PhotoChange = { kind: "keep" } | { kind: "remove" } | { kind: "replace"; photo: Blob };

/** The cafe and date of a coffee are fixed. Delete it and log again to move it. */
export interface CoffeeEdit {
  drink: Drink;
  flavours: FlavourId[];
  goBack: boolean;
  note: string;
  photo: PhotoChange;
}

export type InvitePreview =
  | { status: "valid"; inviterName: string }
  | { status: "already-friends"; inviterName: string }
  | { status: "own" }
  /** Unknown or expired. The two are not told apart, so codes cannot be probed. */
  | { status: "invalid" };

export interface AccountExport {
  exportedAt: string;
  profile: Profile;
  friends: string[];
  coffees: (Omit<Coffee, "userId" | "cafeId"> & { cafe: NewCafe })[];
}

/** Data access. Every method rejects with RepoError, whose message is fit to show people. */
export interface Repo {
  readonly mode: "demo" | "live";
  /** Null when signed in but no profile name has been chosen yet. */
  load(): Promise<Snapshot | null>;
  /** Creates or renames my profile. */
  setName(name: string): Promise<void>;
  /** Returns the id of the cafe the coffee was logged at. */
  addCoffee(input: NewCoffee): Promise<{ cafeId: string }>;
  updateCoffee(id: string, edit: CoffeeEdit): Promise<void>;
  deleteCoffee(id: string): Promise<void>;
  /** Returns an invite code, used at /join/[code]. Valid for INVITE_DAYS. */
  createInvite(): Promise<string>;
  previewInvite(code: string): Promise<InvitePreview>;
  /** Accepting twice is a no-op. */
  acceptInvite(code: string): Promise<void>;
  removeFriend(id: string): Promise<void>;
  exportData(): Promise<AccountExport>;
  /** Removes my photos, coffees, friendships, invites, profile and sign-in. */
  deleteAccount(): Promise<void>;
}

export interface DemoRepository extends Repo {
  readonly mode: "demo";
  /** Puts the sample data back as it was. */
  reset(): Promise<void>;
}

/** Email sign-in. Only exists in live mode. Methods reject with RepoError. */
export interface Auth {
  /** Calls back once with the current state, then on every change. Returns an unsubscribe function. */
  subscribe(listener: (state: { userId: string } | null) => void): () => void;
  /** Sends an email holding a link and, where the template allows, a 6-digit code. returnTo is a same-origin path. */
  sendEmail(email: string, returnTo: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
}

/** Body of a 200 from GET /api/places. With q it searches; with only lat and lng it lists cafes nearby. */
export interface PlacesResponse {
  places: NewCafe[];
}

// Taste engine results. Functions live in src/lib/taste.ts.

export interface CafeGroup {
  /** placeRef ?? id. Used in /cafe/[key], URL-encoded. */
  key: string;
  cafe: Cafe;
  /** Newest first, across every duplicate row of the cafe. */
  coffees: Coffee[];
  /** 3 or more coffees here and the latest says "I'd go back". */
  regulars: Profile[];
}

export interface FlavourWeight {
  id: FlavourId;
  /** Weights sum to 1. For drawing the cup only, never shown as a number. */
  weight: number;
}

export type Band = "close" | "some" | "different" | "unknown";

export interface TasteMatch {
  band: Band;
  /** Flavours both go for, strongest first. */
  shared: FlavourId[];
  /** Cafe keys where the latest verdicts agree. */
  agreedCafes: string[];
  disagreedCafes: string[];
}

export interface FriendMatch {
  friend: Profile;
  match: TasteMatch;
}

export interface Suggestion {
  group: CafeGroup;
  /** Friends whose latest verdict is "I'd go back", closest match first. Never empty. */
  advocates: Profile[];
  /** Flavours the advocates found here that I also go for, strongest first. May be empty. */
  reasonFlavours: FlavourId[];
}
