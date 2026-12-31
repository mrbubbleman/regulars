import type { DemoCafe, DemoFollow } from "./demo-data";
import { DemoStore, isFlavourList, isOneOf, isText, parsePlace, tidy, type State } from "./demo-store";
import {
  circleView,
  followState,
  isFollowing,
  publicView,
  toCafe,
  toProfile,
  toResult,
  viewOf,
  type Shown,
} from "./demo-view";
import { RepoError } from "./errors";
import { cafeKey, compareText, newestFirst } from "./taste";
import {
  DRINKS,
  INVITE_DAYS,
  MAX_CITY,
  MAX_COMMENT,
  MAX_FLAVOURS,
  MAX_NAME,
  MAX_NOTE,
  USERNAME,
  VERDICTS,
  type AccountExport,
  type CoffeeEdit,
  type DemoRepository,
  type InvitePreview,
  type LeaderboardRow,
  type LeaderboardScope,
  type NewCafe,
  type NewCoffee,
  type PersonResult,
  type Profile,
  type ProfileEdit,
  type ProfilePage,
  type Snapshot,
} from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEARCH_FROM = 2;
const SEARCH_LIMIT = 20;
const BOARD_LIMIT = 100;

type CafeInput = { id: string } | NewCafe;
interface Session {
  state: State;
  me: Profile;
}

// Checking what screens send. The live database enforces the same limits.

function cleanProfile({ name, username, homeCity, visibility }: ProfileEdit): ProfileEdit {
  const cleaned = {
    name: name.trim(),
    username: username.trim().toLowerCase(),
    homeCity: homeCity?.trim() || null,
    visibility,
  };
  if (!isText(cleaned.name, 1, MAX_NAME)) {
    throw new RepoError("invalid", `Names need between 1 and ${MAX_NAME} characters. Change it and try again.`);
  }
  if (!USERNAME.test(cleaned.username)) {
    throw new RepoError(
      "invalid",
      "Usernames need 3 to 20 letters, numbers or underscores, without accents or spaces. Change it and try again.",
    );
  }
  if (cleaned.homeCity !== null && !isText(cleaned.homeCity, 1, MAX_CITY)) {
    throw new RepoError("invalid", `City names can be up to ${MAX_CITY} characters. Shorten it and try again.`);
  }
  if (!isOneOf(["public", "private"], visibility)) {
    throw new RepoError("invalid", "Choose whether your account is public or private, then try again.");
  }
  return cleaned;
}

function cleanDetails({ drink, flavours, verdict, note }: Omit<CoffeeEdit, "photo">): Omit<CoffeeEdit, "photo"> {
  if (!isOneOf(DRINKS, drink)) throw new RepoError("invalid", "That drink is not on the list. Choose another one.");
  if (!isFlavourList(flavours)) {
    throw new RepoError("invalid", `Choose between 1 and ${MAX_FLAVOURS} different flavours, then save again.`);
  }
  if (!isOneOf(VERDICTS, verdict)) {
    throw new RepoError("invalid", "Say whether you'd go back, then save again.");
  }
  const trimmed = note.trim();
  if (!isText(trimmed, 0, MAX_NOTE)) {
    throw new RepoError("invalid", `Notes can be up to ${MAX_NOTE} characters. Shorten it and save again.`);
  }
  return { drink, flavours: [...flavours], verdict, note: trimmed };
}

function cleanPlace(cafe: NewCafe): NewCafe {
  const place = parsePlace({ ...cafe, name: cafe.name.trim(), address: cafe.address?.trim() || null });
  if (!place) {
    throw new RepoError("invalid", "That café is missing a name or a spot on the map. Check both and save again.");
  }
  return place;
}

function isSamePlace(cafe: DemoCafe, place: NewCafe): boolean {
  if (place.placeRef !== null) return cafe.placeRef === place.placeRef;
  return (
    cafe.placeRef === null &&
    cafe.name === place.name &&
    cafe.address === place.address &&
    cafe.lat === place.lat &&
    cafe.lng === place.lng
  );
}

function withoutId({ placeRef, name, address, lat, lng }: DemoCafe): NewCafe {
  return { placeRef, name, address, lat, lng };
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

function byName(a: Profile, b: Profile): number {
  return compareText(a.name, b.name) || compareText(a.id, b.id);
}

// Changes to state that was just read, and so belongs to the caller.

function setFollow(state: State, from: string, to: string, next: DemoFollow["state"] | null): void {
  state.follows = state.follows.filter((follow) => follow.from !== from || follow.to !== to);
  if (next) state.follows.push({ from, to, state: next });
}

function cancelInvites({ state, me }: Session): void {
  state.invites = state.invites.filter(({ inviterId }) => inviterId !== me.id);
}

function keysOf(state: State): Map<string, string> {
  return new Map(state.cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
}

/** My own row for a place, added if there is none. A place added by hand has nothing to match on, so is always new. */
function myRowFor({ state, me }: Session, place: NewCafe): DemoCafe {
  const mine = state.cafes.find(
    (row) => row.createdBy === me.id && row.placeRef !== null && row.placeRef === place.placeRef,
  );
  if (mine) return mine;
  const added = { id: newId(), ...place, createdBy: me.id };
  state.cafes.push(added);
  return added;
}

/** A café on my map, or on a public page. One from a public page gets a row of my own, so it stays if they leave. */
function findCafe(session: Session, id: string, now: Date): DemoCafe {
  const { state } = session;
  const visible = circleView(state, now).cafes.find((cafe) => cafe.id === id);
  if (visible) return visible;
  const cafe = state.cafes.find((row) => row.id === id);
  const onPublicPage = state.people.some(
    (person) =>
      person.visibility === "public" &&
      !state.blocked.includes(person.id) &&
      publicView(state, person.id, now).coffees.some(({ cafeId }) => cafeId === id),
  );
  if (!cafe || !onPublicPage) throw new RepoError("not-found", "That café is no longer on your map. Choose it again.");
  return myRowFor(session, withoutId(cafe));
}

function findPerson({ state }: Session, id: string): Profile {
  const person = state.people.find((row) => row.id === id);
  if (!person) throw new RepoError("not-found", "That account is no longer here. Search for someone else.");
  return person;
}

/**
 * The whole app on one device. The other people are samples: they never answer, so a request to a private account
 * stays a request. Nothing is awaited between a read and its write, so two saves cannot overwrite each other.
 */
export class DemoRepo implements DemoRepository {
  readonly mode = "demo";
  readonly #store: DemoStore;

  constructor(storage: Storage) {
    this.#store = new DemoStore(storage);
  }

  async load(): Promise<Snapshot | null> {
    const state = this.#store.read();
    const me = state.people.find(({ id }) => id === state.myId);
    if (!me) return null;
    const { coffees, rankings, cafes, wants } = circleView(state, new Date());
    const seen = new Set(coffees.map(({ id }) => id));
    const profiles = new Map(state.people.map((person) => [person.id, toProfile(state, person)]));
    const list = (belongs: (id: string) => boolean) =>
      [...profiles.values()].filter(({ id }) => belongs(id)).toSorted(byName);
    return {
      me,
      following: list((id) => isFollowing(state, id)),
      followers: list((id) => ["open", "approved"].includes(followState(state, id, me.id) ?? "")),
      requests: list((id) => followState(state, id, me.id) === "pending"),
      requested: list((id) => followState(state, me.id, id) === "pending"),
      blocked: list((id) => state.blocked.includes(id)),
      cafes: cafes.map(toCafe),
      coffees: coffees.map((coffee) => this.#store.withPhoto(coffee)).toSorted(newestFirst),
      rankings,
      wants: wants.toSorted((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt) || compareText(a.cafeId, b.cafeId)),
      likes: state.likes.filter(({ coffeeId, userId }) => seen.has(coffeeId) && !state.blocked.includes(userId)),
      comments: state.comments
        .toSorted((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt) || compareText(a.id, b.id))
        .flatMap(({ authorId, ...comment }) => {
          const author = profiles.get(authorId);
          return author && seen.has(comment.coffeeId) && !state.blocked.includes(authorId)
            ? [{ ...comment, author }]
            : [];
        }),
    };
  }

  async saveProfile(edit: ProfileEdit): Promise<void> {
    const profile = cleanProfile(edit);
    const state = this.#store.read();
    if (state.people.some(({ id, username }) => id !== state.myId && username === profile.username)) {
      throw new RepoError("username-taken", "Someone already has that username. Try another one.");
    }
    const id = state.myId ?? newId();
    const me = { id, ...profile };
    const isNew = state.myId === null;
    state.people = isNew ? [...state.people, me] : state.people.map((person) => (person.id === id ? me : person));
    state.myId = id;
    if (profile.visibility === "private") {
      state.follows = state.follows.map((follow) =>
        follow.to === id && follow.state === "open" ? { ...follow, state: "pending" } : follow,
      );
    }
    this.#store.write(state);
  }

  async addCoffee(input: NewCoffee): Promise<{ cafeId: string; unranked: boolean }> {
    if (!UUID.test(input.id)) {
      throw new RepoError("invalid", "This coffee could not be saved. Start a new one and try again.");
    }
    const id = input.id.toLowerCase();
    const details = cleanDetails(input);
    const place = "id" in input.cafe ? null : cleanPlace(input.cafe);
    const photoUrl = input.photo ? await photoToUrl(input.photo) : null;

    const session = this.#signedIn();
    const { state, me } = session;
    const now = new Date();
    const cafe = this.#cafeForCoffee(session, id, place ?? input.cafe, now);
    const key = cafeKey(cafe);
    const keys = keysOf(state);
    const verdictBefore = state.rankings.find((row) => row.userId === me.id && keys.get(row.cafeId) === key)?.verdict;

    const saved = state.coffees.find((coffee) => coffee.id === id);
    // A retry may carry newer details, because the draft can be edited after a save that seemed to fail.
    if (saved) Object.assign(saved, details, { hasPhoto: photoUrl !== null });
    else {
      state.coffees.push({
        id,
        userId: me.id,
        cafeId: cafe.id,
        ...details,
        hadAt: now.toISOString(),
        hasPhoto: photoUrl !== null,
      });
    }
    state.wants = state.wants.filter(({ cafeId }) => keys.get(cafeId) !== key);
    this.#store.writeWithPhoto(tidy(state), id, photoUrl);

    const [latest, previous] = state.coffees
      .filter((coffee) => coffee.userId === me.id && keys.get(coffee.cafeId) === key)
      .toSorted(newestFirst);
    const isLatest = latest?.id === id;
    // The second half gives a retry the answer that was lost with the first reply.
    const unranked = isLatest && (verdictBefore !== details.verdict || previous?.verdict !== details.verdict);
    return { cafeId: cafe.id, unranked };
  }

  async updateCoffee(id: string, edit: CoffeeEdit): Promise<void> {
    const details = cleanDetails(edit);
    const photoUrl = edit.photo.kind === "replace" ? await photoToUrl(edit.photo.photo) : null;

    const { state, me } = this.#signedIn();
    const coffee = state.coffees.find((saved) => saved.id === id && saved.userId === me.id);
    if (!coffee) throw new RepoError("not-found", "That coffee has already been deleted. Go back to the map.");
    Object.assign(coffee, details);
    if (edit.photo.kind === "keep") {
      this.#store.write(tidy(state));
      return;
    }
    coffee.hasPhoto = photoUrl !== null;
    this.#store.writeWithPhoto(tidy(state), id, photoUrl);
  }

  /** Deleting twice is a no-op, so a retry is safe. */
  async deleteCoffee(id: string): Promise<void> {
    const { state, me } = this.#signedIn();
    if (!state.coffees.some((coffee) => coffee.id === id && coffee.userId === me.id)) return;
    state.coffees = state.coffees.filter((coffee) => coffee.id !== id);
    this.#store.writeWithPhoto(tidy(state), id, null);
  }

  async createInvite(): Promise<string> {
    const { state, me } = this.#signedIn();
    const now = Date.now();
    const code = randomHex(16);
    state.invites = state.invites.filter(
      ({ inviterId, expiresAt }) => inviterId !== me.id || Date.parse(expiresAt) > now,
    );
    const expiresAt = new Date(now + INVITE_DAYS * 86_400_000).toISOString();
    state.invites.push({ code, inviterId: me.id, expiresAt });
    this.#store.write(state);
    return code;
  }

  async previewInvite(code: string): Promise<InvitePreview> {
    const state = this.#store.read();
    const inviter = this.#inviter(state, code);
    if (!inviter) return { status: "invalid" };
    if (inviter.id === state.myId) return { status: "own" };
    return { status: isFollowing(state, inviter.id) ? "already-following" : "valid", inviterName: inviter.name };
  }

  async acceptInvite(code: string): Promise<void> {
    const { state, me } = this.#signedIn();
    const inviter = this.#inviter(state, code);
    if (!inviter) {
      throw new RepoError(
        "invite-invalid",
        "This invite has expired or the link is wrong. Ask your friend for a new one.",
      );
    }
    if (inviter.id === me.id) {
      throw new RepoError("invite-own", "This is your own invite. Send it to a friend instead.");
    }
    // Replaces a request, or a follow of a public account, with the full one an invite brings.
    setFollow(state, me.id, inviter.id, "approved");
    setFollow(state, inviter.id, me.id, "approved");
    this.#store.write(state);
  }

  async rankCafe(cafeId: string, position: number): Promise<void> {
    const { state, me } = this.#signedIn();
    if (!Number.isInteger(position) || position < 0) {
      throw new RepoError("invalid", "That place in your list is not possible. Try again.");
    }
    const keys = keysOf(state);
    const key = keys.get(cafeId);
    const moved = state.rankings.find((row) => row.userId === me.id && keys.get(row.cafeId) === key);
    if (key === undefined || !moved) {
      throw new RepoError("not-found", "That café is not in your list. Log a coffee there first.");
    }
    const others = state.rankings
      .filter((row) => row.userId === me.id && row.verdict === moved.verdict && row !== moved)
      .toSorted((a, b) => a.position - b.position);
    others.splice(position, 0, moved);
    others.forEach((row, index) => (row.position = index));
    this.#store.write(state);
  }

  async setWant(cafe: CafeInput, wanted: boolean): Promise<void> {
    const place = "id" in cafe ? null : cleanPlace(cafe);
    const session = this.#signedIn();
    const { state, me } = session;
    const keys = keysOf(state);

    if (!wanted) {
      const key = "id" in cafe ? keys.get(cafe.id) : undefined;
      const removed = new Set(
        state.cafes.filter((row) => (place ? isSamePlace(row, place) : cafeKey(row) === key)).map(({ id }) => id),
      );
      const dropped = new Set(state.wants.map(({ cafeId }) => cafeId).filter((id) => removed.has(id)));
      state.wants = state.wants.filter(({ cafeId }) => !dropped.has(cafeId));
      // A row I added only to want it would otherwise stay behind as an empty pin.
      const logged = new Set(state.coffees.map(({ cafeId }) => cafeId));
      state.cafes = state.cafes.filter(
        ({ id, createdBy }) => createdBy !== me.id || !dropped.has(id) || logged.has(id),
      );
      this.#store.write(state);
      return;
    }

    if (
      place &&
      state.wants.some(({ cafeId }) => state.cafes.some((row) => row.id === cafeId && isSamePlace(row, place)))
    ) {
      return;
    }
    const row = place ? myRowFor(session, place) : "id" in cafe ? findCafe(session, cafe.id, new Date()) : null;
    if (!row || state.wants.some(({ cafeId }) => keys.get(cafeId) === cafeKey(row))) return;
    state.wants.push({ cafeId: row.id, addedAt: new Date().toISOString() });
    this.#store.write(state);
  }

  async setLike(coffeeId: string, liked: boolean): Promise<void> {
    const { state, me } = this.#signedIn();
    if (liked) this.#requireCoffee(state, coffeeId);
    state.likes = state.likes.filter((like) => like.coffeeId !== coffeeId || like.userId !== me.id);
    if (liked) state.likes.push({ coffeeId, userId: me.id });
    this.#store.write(state);
  }

  async addComment(input: { id: string; coffeeId: string; text: string }): Promise<void> {
    const id = input.id.toLowerCase();
    const text = input.text.trim();
    if (!UUID.test(id)) {
      throw new RepoError("invalid", "This comment could not be saved. Copy it, reload the page and try again.");
    }
    if (!isText(text, 1, MAX_COMMENT)) {
      throw new RepoError("invalid", `Comments need between 1 and ${MAX_COMMENT} characters. Change it and try again.`);
    }
    const { state, me } = this.#signedIn();
    this.#requireCoffee(state, input.coffeeId);
    const saved = state.comments.find((comment) => comment.id === id);
    if (saved && (saved.authorId !== me.id || saved.coffeeId !== input.coffeeId)) {
      throw new RepoError("invalid", "This comment is already saved on another coffee. Write a new one.");
    }
    if (saved) saved.text = text;
    else {
      state.comments.push({
        id,
        coffeeId: input.coffeeId,
        authorId: me.id,
        text,
        createdAt: new Date().toISOString(),
      });
    }
    this.#store.write(state);
  }

  async deleteComment(id: string): Promise<void> {
    const { state, me } = this.#signedIn();
    const mine = new Set(state.coffees.filter(({ userId }) => userId === me.id).map((coffee) => coffee.id));
    state.comments = state.comments.filter(
      (comment) => comment.id !== id || (comment.authorId !== me.id && !mine.has(comment.coffeeId)),
    );
    this.#store.write(state);
  }

  async searchPeople(query: string): Promise<PersonResult[]> {
    const { state } = this.#signedIn();
    const wanted = query.trim().replace(/^@/, "").toLowerCase();
    if ([...wanted].length < SEARCH_FROM) return [];
    const exact = ({ username }: Profile) => (username === wanted ? 0 : 1);
    return state.people
      .filter(({ id }) => !state.blocked.includes(id))
      .filter(({ name, username }) => username.startsWith(wanted) || name.toLowerCase().startsWith(wanted))
      .toSorted((a, b) => exact(a) - exact(b) || compareText(a.name, b.name) || compareText(a.username, b.username))
      .slice(0, SEARCH_LIMIT)
      .map((person) => toResult(state, person));
  }

  async loadProfile(username: string): Promise<ProfilePage | null> {
    const { state } = this.#signedIn();
    const wanted = username.trim().toLowerCase();
    const person = state.people.find((row) => row.username === wanted);
    if (!person || state.blocked.includes(person.id)) return null;
    const accepted = state.follows.filter((follow) => follow.state !== "pending");
    const shown = viewOf(state, person, new Date());
    return {
      ...toResult(state, person),
      followers: accepted.filter(({ to }) => to === person.id).length,
      following: accepted.filter(({ from }) => from === person.id).length,
      content: shown ? { kind: "visible", ...this.#pageContent(state, shown) } : { kind: "hidden" },
    };
  }

  /**
   * People I follow are counted by what I can see of them. The city board counts everyone, me included, by what a
   * stranger can see: a number that rose at once would say when someone is out.
   */
  async leaderboard(scope: LeaderboardScope): Promise<LeaderboardRow[]> {
    const { state, me } = this.#signedIn();
    const now = new Date();
    const keys = keysOf(state);
    const count = (shown: Shown | null) => new Set(shown?.coffees.map(({ cafeId }) => keys.get(cafeId))).size;
    const city = me.homeCity?.toLowerCase();
    const rows =
      scope === "following"
        ? state.people
            .filter(({ id }) => id === me.id || isFollowing(state, id))
            .map((person) => ({ person, cafes: count(viewOf(state, person, now)) }))
        : state.people
            .filter(({ id, visibility }) => id === me.id || visibility === "public")
            .filter(({ id, homeCity }) => city && homeCity?.toLowerCase() === city && !state.blocked.includes(id))
            .map((person) => ({ person, cafes: count(publicView(state, person.id, now)) }))
            .filter(({ cafes }) => cafes > 0);
    return rows
      .toSorted((a, b) => b.cafes - a.cafes || byName(a.person, b.person))
      .slice(0, scope === "city" ? BOARD_LIMIT : undefined)
      .map(({ person, cafes }) => ({
        profile: toProfile(state, person),
        cafes,
        place: 1 + rows.filter((row) => row.cafes > cafes).length,
      }));
  }

  async follow(id: string): Promise<"following" | "requested"> {
    const session = this.#signedIn();
    const { state, me } = session;
    if (id === me.id) throw new RepoError("invalid", "This is your own account. Follow someone else.");
    const person = findPerson(session, id);
    if (state.blocked.includes(id)) {
      throw new RepoError("not-found", "That account is no longer here. Search for someone else.");
    }
    if (isFollowing(state, id)) return "following";
    const isPublic = person.visibility === "public";
    setFollow(state, me.id, id, isPublic ? "open" : "pending");
    this.#store.write(state);
    return isPublic ? "following" : "requested";
  }

  async unfollow(id: string): Promise<void> {
    const { state, me } = this.#signedIn();
    setFollow(state, me.id, id, null);
    this.#store.write(state);
  }

  async answerRequest(id: string, accept: boolean): Promise<void> {
    const { state, me } = this.#signedIn();
    if (followState(state, id, me.id) !== "pending") return;
    setFollow(state, id, me.id, accept ? "approved" : null);
    this.#store.write(state);
  }

  async removeFollower(id: string): Promise<void> {
    const session = this.#signedIn();
    const { state, me } = session;
    setFollow(state, id, me.id, null);
    cancelInvites(session);
    this.#store.write(state);
  }

  /** Likes and comments between us go for good, or my other followers would still see ones that I no longer can. */
  async block(id: string): Promise<void> {
    const session = this.#signedIn();
    const { state, me } = session;
    if (id === me.id) throw new RepoError("invalid", "This is your own account. You can only block other people.");
    findPerson(session, id);
    if (!state.blocked.includes(id)) state.blocked.push(id);
    setFollow(state, me.id, id, null);
    setFollow(state, id, me.id, null);
    cancelInvites(session);
    const ownerOf = new Map(state.coffees.map((coffee) => [coffee.id, coffee.userId]));
    const isBetweenUs = (coffeeId: string, by: string) => {
      const owner = ownerOf.get(coffeeId);
      return (owner === me.id && by === id) || (owner === id && by === me.id);
    };
    state.likes = state.likes.filter(({ coffeeId, userId }) => !isBetweenUs(coffeeId, userId));
    state.comments = state.comments.filter(({ coffeeId, authorId }) => !isBetweenUs(coffeeId, authorId));
    this.#store.write(state);
  }

  async unblock(id: string): Promise<void> {
    const { state } = this.#signedIn();
    state.blocked = state.blocked.filter((blocked) => blocked !== id);
    this.#store.write(state);
  }

  /** Nobody reads demo reports, so nothing is kept. Like the live one, it never says whether the target exists. */
  async report(): Promise<void> {
    this.#signedIn();
  }

  async exportData(): Promise<AccountExport> {
    const { state, me } = this.#signedIn();
    const places = new Map(state.cafes.map((cafe) => [cafe.id, withoutId(cafe)]));
    const usernames = (ids: string[]) =>
      state.people
        .filter(({ id }) => ids.includes(id))
        .map(({ username }) => username)
        .toSorted(compareText);
    const accepted = state.follows.filter((follow) => follow.state !== "pending");
    return {
      exportedAt: new Date().toISOString(),
      profile: me,
      following: usernames(accepted.filter(({ from }) => from === me.id).map(({ to }) => to)),
      followers: usernames(accepted.filter(({ to }) => to === me.id).map(({ from }) => from)),
      rankings: state.rankings
        .filter(({ userId }) => userId === me.id)
        .toSorted((a, b) => VERDICTS.indexOf(a.verdict) - VERDICTS.indexOf(b.verdict) || a.position - b.position)
        .flatMap(({ cafeId, verdict, position }) => {
          const cafe = places.get(cafeId);
          return cafe ? [{ cafe, verdict, position }] : [];
        }),
      wants: circleView(state, new Date())
        .wants.toSorted((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt))
        .flatMap(({ cafeId, addedAt }) => {
          const cafe = places.get(cafeId);
          return cafe ? [{ cafe, addedAt }] : [];
        }),
      comments: state.comments
        .filter(({ authorId }) => authorId === me.id)
        .toSorted((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
        .map(({ text, createdAt }) => ({ text, createdAt })),
      coffees: state.coffees
        .filter(({ userId }) => userId === me.id)
        .map((coffee) => this.#store.withPhoto(coffee))
        .toSorted(newestFirst)
        .flatMap(({ id, cafeId, drink, flavours, verdict, note, photoUrl, hadAt }) => {
          const cafe = places.get(cafeId);
          return cafe ? [{ id, drink, flavours, verdict, note, photoUrl, hadAt, cafe }] : [];
        }),
    };
  }

  /** The other people stay, as they would on a server, so the samples do not come back until reset. */
  async deleteAccount(): Promise<void> {
    const state = this.#store.read();
    this.#store.clearPhotos();
    this.#store.write(tidy({ ...state, people: state.people.filter(({ id }) => id !== state.myId), myId: null }));
  }

  async reset(): Promise<void> {
    this.#store.startWithSamples();
  }

  #signedIn(): Session {
    const state = this.#store.read();
    const me = state.people.find(({ id }) => id === state.myId);
    if (!me) throw new RepoError("invalid", "Choose a name first, then try again.");
    return { state, me };
  }

  /** Null for a code that is unknown, expired, or from someone blocked. */
  #inviter(state: State, code: string): Profile | null {
    const invite = state.invites.find((row) => row.code === code && Date.parse(row.expiresAt) > Date.now());
    const inviter = state.people.find(({ id }) => id === invite?.inviterId);
    return inviter && !state.blocked.includes(inviter.id) ? inviter : null;
  }

  /** A coffee that is already saved keeps its café. */
  #cafeForCoffee(session: Session, coffeeId: string, input: CafeInput, now: Date): DemoCafe {
    const { state, me } = session;
    const saved = state.coffees.find(({ id }) => id === coffeeId);
    if (!saved) return "id" in input ? findCafe(session, input.id, now) : myRowFor(session, input);
    const savedAt = state.cafes.find(({ id }) => id === saved.cafeId);
    const asked = "id" in input ? state.cafes.find(({ id }) => id === input.id) : undefined;
    const isSame =
      savedAt && ("id" in input ? asked && cafeKey(asked) === cafeKey(savedAt) : isSamePlace(savedAt, input));
    if (saved.userId !== me.id || !savedAt || !isSame) {
      throw new RepoError("invalid", "This coffee is already saved at another café. Start a new one to log it here.");
    }
    return savedAt;
  }

  #requireCoffee(state: State, coffeeId: string): void {
    if (circleView(state, new Date()).coffees.some(({ id }) => id === coffeeId)) return;
    throw new RepoError("not-found", "That coffee is no longer here. Reload the page.");
  }

  #pageContent(state: State, { coffees, rankings }: Shown): Pick<Snapshot, "cafes" | "coffees" | "rankings"> {
    const logged = new Set(coffees.map(({ cafeId }) => cafeId));
    return {
      cafes: state.cafes.filter(({ id }) => logged.has(id)).map(toCafe),
      coffees: coffees.map((coffee) => this.#store.withPhoto(coffee)).toSorted(newestFirst),
      rankings,
    };
  }
}
