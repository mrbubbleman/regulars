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
export const MAX_COMMENT = 280;
export const MAX_CITY = 60;
/** Lower case letters, digits and underscore. */
export const USERNAME = /^[a-z0-9_]{3,20}$/;
/** Scores stay hidden until someone has ranked this many cafes. */
export const SCORES_FROM = 5;

/** Best first. "I'd go back", "It was all right", "Once was enough". */
export const VERDICTS = ["back", "fine", "once"] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface Profile {
  id: string;
  name: string;
  username: string;
  homeCity: string | null;
  visibility: "public" | "private";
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
  verdict: Verdict;
  /** Empty string when there is no note. */
  note: string;
  photoUrl: string | null;
  /** ISO timestamp */
  hadAt: string;
}

/** Where a cafe stands in one person's list. Covers every duplicate row of the cafe through its key. */
export interface Ranking {
  userId: string;
  cafeId: string;
  verdict: Verdict;
  /** 0 is best. Counts from 0 without gaps within one person's verdict. */
  position: number;
}

export interface Want {
  cafeId: string;
  /** ISO timestamp */
  addedAt: string;
}

export interface Like {
  coffeeId: string;
  userId: string;
}

export interface Comment {
  id: string;
  coffeeId: string;
  author: Profile;
  text: string;
  /** ISO timestamp */
  createdAt: string;
}

/** Everything the signed-in person may see without asking for a public profile. Coffees are newest first. */
export interface Snapshot {
  me: Profile;
  /** People I follow, once accepted. */
  following: Profile[];
  followers: Profile[];
  /** People waiting for me to approve them. */
  requests: Profile[];
  /** People I have asked to follow. */
  requested: Profile[];
  blocked: Profile[];
  cafes: Cafe[];
  /** Mine and those of people I follow. The same goes for rankings. */
  coffees: Coffee[];
  rankings: Ranking[];
  /** Mine only, newest first. */
  wants: Want[];
  /** On the coffees above. */
  likes: Like[];
  /** On the coffees above, oldest first. Never from anyone blocked either way. */
  comments: Comment[];
}

export type NewCafe = Omit<Cafe, "id">;

export interface NewCoffee {
  /** UUID made when the draft starts. Saving the same id twice stores one coffee, so a retry is safe. */
  id: string;
  /** An existing cafe id, or a new place to create. */
  cafe: { id: string } | NewCafe;
  drink: Drink;
  flavours: FlavourId[];
  verdict: Verdict;
  note: string;
  /** Already resized and re-encoded as JPEG, so it carries no EXIF. */
  photo: Blob | null;
}

export type PhotoChange = { kind: "keep" } | { kind: "remove" } | { kind: "replace"; photo: Blob };

/** The cafe and date of a coffee are fixed. Delete it and log again to move it. */
export interface CoffeeEdit {
  drink: Drink;
  flavours: FlavourId[];
  verdict: Verdict;
  note: string;
  photo: PhotoChange;
}

export type InvitePreview =
  | { status: "valid"; inviterName: string }
  | { status: "already-following"; inviterName: string }
  | { status: "own" }
  /** Unknown or expired. The two are not told apart, so codes cannot be probed. */
  | { status: "invalid" };

export interface ProfileEdit {
  name: string;
  username: string;
  homeCity: string | null;
  visibility: Profile["visibility"];
}

export type Relation = "me" | "following" | "requested" | "none";

export interface PersonResult {
  profile: Profile;
  relation: Relation;
}

/** Someone's page. For strangers: no hand-added cafes, nothing from the last 24 hours, and hadAt is midnight UTC. */
export interface ProfilePage extends PersonResult {
  followers: number;
  following: number;
  content: { kind: "hidden" } | { kind: "visible"; cafes: Cafe[]; coffees: Coffee[]; rankings: Ranking[] };
}

export type LeaderboardScope = "following" | "city";

export interface LeaderboardRow {
  profile: Profile;
  /** Distinct cafes visited. */
  cafes: number;
  /** 1 is top. Ties share a place, and the next place is skipped. */
  place: number;
}

export interface Report {
  target: { kind: "person" | "coffee" | "comment"; id: string };
  reason: "spam" | "unkind" | "private-information" | "something-else";
}

export interface AccountExport {
  exportedAt: string;
  profile: Profile;
  following: string[];
  followers: string[];
  rankings: { cafe: NewCafe; verdict: Verdict; position: number }[];
  wants: { cafe: NewCafe; addedAt: string }[];
  comments: { text: string; createdAt: string }[];
  coffees: (Omit<Coffee, "userId" | "cafeId"> & { cafe: NewCafe })[];
}

/** Data access. Every method rejects with RepoError, whose message is fit to show people. */
export interface Repo {
  readonly mode: "demo" | "live";
  /** Null when signed in but no profile name has been chosen yet. */
  load(): Promise<Snapshot | null>;
  /** Creates or changes my profile. Rejects with "username-taken" when someone else has the username. */
  saveProfile(edit: ProfileEdit): Promise<void>;
  /**
   * Also takes the cafe off my Want to try list. unranked is true when the cafe is new to my ranking or its verdict
   * changed: it is then in the middle of its verdict's list, and the app offers comparisons.
   */
  addCoffee(input: NewCoffee): Promise<{ cafeId: string; unranked: boolean }>;
  updateCoffee(id: string, edit: CoffeeEdit): Promise<void>;
  deleteCoffee(id: string): Promise<void>;
  /** Returns an invite code, used at /join/[code]. Valid for INVITE_DAYS. */
  createInvite(): Promise<string>;
  previewInvite(code: string): Promise<InvitePreview>;
  /** We then follow each other. Accepting twice is a no-op. */
  acceptInvite(code: string): Promise<void>;
  /** Moves a cafe within its verdict's list. A position past the end means last. */
  rankCafe(cafeId: string, position: number): Promise<void>;
  setWant(cafe: { id: string } | NewCafe, wanted: boolean): Promise<void>;
  setLike(coffeeId: string, liked: boolean): Promise<void>;
  /** id is made on the device, so a retry is safe. */
  addComment(input: { id: string; coffeeId: string; text: string }): Promise<void>;
  /** My own comments, or anyone's on my coffees. */
  deleteComment(id: string): Promise<void>;
  /** Prefix match on username or name, at most 20. Leaves out anyone blocked either way. */
  searchPeople(query: string): Promise<PersonResult[]>;
  /** Null when there is no such person, or either of us has blocked the other. */
  loadProfile(username: string): Promise<ProfilePage | null>;
  leaderboard(scope: LeaderboardScope): Promise<LeaderboardRow[]>;
  follow(id: string): Promise<"following" | "requested">;
  /** Also withdraws a request. */
  unfollow(id: string): Promise<void>;
  answerRequest(id: string, accept: boolean): Promise<void>;
  /** Also cancels my open invites, so they cannot return by an old link. The same goes for block. */
  removeFollower(id: string): Promise<void>;
  block(id: string): Promise<void>;
  unblock(id: string): Promise<void>;
  report(report: Report): Promise<void>;
  exportData(): Promise<AccountExport>;
  /** Removes everything of mine, then my sign-in. */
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
  /** 3 or more coffees here and the latest verdict is "back". */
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
  /** 0 to 100, whole. Null when the band is "unknown". */
  percent: number | null;
  /** Flavours both go for, strongest first. */
  shared: FlavourId[];
  /** Cafe keys where the latest verdicts agree. */
  agreedCafes: string[];
  disagreedCafes: string[];
}

export interface PersonMatch {
  person: Profile;
  match: TasteMatch;
}

export interface Suggestion {
  group: CafeGroup;
  /** People I follow whose latest verdict is "back", closest match first. Never empty. */
  advocates: Profile[];
  /** Flavours the advocates found here that I also go for, strongest first. May be empty. */
  reasonFlavours: FlavourId[];
  /** Null when nobody who has been here has scores yet. */
  predicted: ScoreFrom | null;
}

/** An average or prediction, and how many people it comes from. */
export interface ScoreFrom {
  score: number;
  people: number;
}

export interface CafeScores {
  /** Null until I have ranked SCORES_FROM cafes, or when I have not ranked this one. */
  mine: number | null;
  following: ScoreFrom | null;
  predicted: ScoreFrom | null;
}

/** One step of placing a cafe. */
export type RankStep =
  /** skipTo is where the cafe goes if they stop here: the middle of what the answers so far leave open. */
  { kind: "compare"; against: string; skipTo: number } | { kind: "done"; position: number };
