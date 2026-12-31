// Live mode data access. Who may see or change what is decided by the policies in supabase/migrations, not here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepoError } from "./errors";
import { FLAVOUR_BY_ID, type FlavourId } from "./flavours";
import { signedOut, toRepoError } from "./supabase-errors";
import { newestFirst } from "./taste";
import {
  DRINKS,
  MAX_COMMENT,
  MAX_CITY,
  MAX_FLAVOURS,
  MAX_NAME,
  MAX_NOTE,
  USERNAME,
  VERDICTS,
  type AccountExport,
  type Cafe,
  type Coffee,
  type CoffeeEdit,
  type Comment,
  type Drink,
  type InvitePreview,
  type LeaderboardRow,
  type LeaderboardScope,
  type Like,
  type NewCafe,
  type NewCoffee,
  type PersonResult,
  type Profile,
  type ProfileEdit,
  type ProfilePage,
  type Ranking,
  type Relation,
  type Report,
  type Repo,
  type Snapshot,
  type Verdict,
  type Want,
} from "./types";

const BUCKET = "coffee-photos";
/** The most files Storage lists, removes or signs at once. */
const PAGE = 1000;
const VIEW_SECONDS = 60 * 60;
/** Long enough to download the photos in an export. */
const EXPORT_SECONDS = 24 * 60 * 60;

const TRY_AGAIN = "That did not work. Reload the page and try again.";
const BAD_PLACE = "That café is missing a name or a spot on the map. Check both and save again.";
const BAD_COFFEE = `Check the drink, 1 to ${MAX_FLAVOURS} flavours and a note of up to ${MAX_NOTE} characters, then save again.`;
const BAD_PHOTO = "That photo could not be used. Choose another one, or save without it.";

type StoredCoffee = Omit<Coffee, "photoUrl"> & { photoPath: string | null };

interface StoredContent {
  cafes: Cafe[];
  coffees: StoredCoffee[];
  rankings: Ranking[];
}

// Checking what comes back ------------------------------------------------------------------------------------------

function unexpected(): RepoError {
  return new RepoError("unavailable", "Regulars has been updated. Reload the page to carry on.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTextOrNull(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isDrink(value: unknown): value is Drink {
  return DRINKS.some((drink) => drink === value);
}

function isFlavour(value: unknown): value is FlavourId {
  return typeof value === "string" && Object.hasOwn(FLAVOUR_BY_ID, value);
}

function isVerdict(value: unknown): value is Verdict {
  return VERDICTS.some((verdict) => verdict === value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isRelation(value: unknown): value is Relation {
  return value === "me" || value === "following" || value === "requested" || value === "none";
}

function toRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw unexpected();
  return value;
}

function toList<T>(value: unknown, parse: (row: Record<string, unknown>) => T): T[] {
  if (!Array.isArray(value)) throw unexpected();
  return value.map((row) => parse(toRecord(row)));
}

function firstRow(data: unknown): Record<string, unknown> {
  return toRecord(Array.isArray(data) ? data[0] : null);
}

function toDate(value: unknown): string {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) throw unexpected();
  return new Date(value).toISOString();
}

function parseProfile({ id, name, username, home_city: homeCity, visibility }: Record<string, unknown>): Profile {
  if (typeof id !== "string" || typeof name !== "string" || typeof username !== "string") throw unexpected();
  if (!isTextOrNull(homeCity) || (visibility !== "public" && visibility !== "private")) throw unexpected();
  return { id, name, username, homeCity, visibility };
}

function parseCafe({ id, place_ref: placeRef, name, address, lat, lng }: Record<string, unknown>): Cafe {
  if (typeof id !== "string" || typeof name !== "string" || typeof lat !== "number" || typeof lng !== "number") {
    throw unexpected();
  }
  if (!isTextOrNull(placeRef) || !isTextOrNull(address)) throw unexpected();
  return { id, placeRef, name, address, lat, lng };
}

function parseCoffee(row: Record<string, unknown>): StoredCoffee {
  const { id, user_id: userId, cafe_id: cafeId, drink, flavours, verdict, note, photo_path: photoPath } = row;
  if (typeof id !== "string" || typeof userId !== "string" || typeof cafeId !== "string") throw unexpected();
  if (!isDrink(drink) || !Array.isArray(flavours) || !flavours.every(isFlavour)) throw unexpected();
  if (!isVerdict(verdict) || typeof note !== "string" || !isTextOrNull(photoPath)) throw unexpected();
  return { id, userId, cafeId, drink, flavours, verdict, note, photoPath, hadAt: toDate(row.had_at) };
}

function parseRanking({ user_id: userId, cafe_id: cafeId, verdict, position }: Record<string, unknown>): Ranking {
  if (typeof userId !== "string" || typeof cafeId !== "string" || !isVerdict(verdict) || !isCount(position)) {
    throw unexpected();
  }
  return { userId, cafeId, verdict, position };
}

function parseWant({ cafe_id: cafeId, added_at: addedAt }: Record<string, unknown>): Want {
  if (typeof cafeId !== "string") throw unexpected();
  return { cafeId, addedAt: toDate(addedAt) };
}

function parseLike({ coffee_id: coffeeId, user_id: userId }: Record<string, unknown>): Like {
  if (typeof coffeeId !== "string" || typeof userId !== "string") throw unexpected();
  return { coffeeId, userId };
}

function parseComment(row: Record<string, unknown>): Comment {
  const { id, coffee_id: coffeeId, author, text, created_at: createdAt } = row;
  if (typeof id !== "string" || typeof coffeeId !== "string" || typeof text !== "string") throw unexpected();
  return { id, coffeeId, author: parseProfile(toRecord(author)), text, createdAt: toDate(createdAt) };
}

function parsePerson({ profile, relation }: Record<string, unknown>): PersonResult {
  if (!isRelation(relation)) throw unexpected();
  return { profile: parseProfile(toRecord(profile)), relation };
}

function parseBoardRow({ profile, cafes, place }: Record<string, unknown>): LeaderboardRow {
  if (!isCount(cafes) || !isCount(place)) throw unexpected();
  return { profile: parseProfile(toRecord(profile)), cafes, place };
}

function parseContent({ cafes, coffees, rankings }: Record<string, unknown>): StoredContent {
  return {
    cafes: toList(cafes, parseCafe),
    coffees: toList(coffees, parseCoffee),
    rankings: toList(rankings, parseRanking),
  };
}

function toPlace({ placeRef, name, address, lat, lng }: Cafe): NewCafe {
  return { placeRef, name, address, lat, lng };
}

/** How our functions take a cafe: either its id, or a place to find or add. */
function cafeArgs(cafe: { id: string } | NewCafe): Record<string, unknown> {
  const place = "id" in cafe ? null : cafe;
  return {
    p_cafe_id: "id" in cafe ? cafe.id : null,
    p_place_ref: place?.placeRef ?? null,
    p_cafe_name: place?.name.trim() ?? null,
    p_address: place?.address?.trim() || null,
    p_lat: place?.lat ?? null,
    p_lng: place?.lng ?? null,
  };
}

export class SupabaseRepo implements Repo {
  readonly mode = "live";
  readonly #client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.#client = client;
  }

  load(): Promise<Snapshot | null> {
    return this.#snapshot(VIEW_SECONDS);
  }

  async saveProfile(edit: ProfileEdit): Promise<void> {
    await this.#userId();
    const username = edit.username.trim().toLowerCase();
    if (!USERNAME.test(username)) {
      throw new RepoError(
        "invalid",
        "Usernames need 3 to 20 letters, numbers or underscores, with no accents. Change it and try again.",
      );
    }
    await this.#rpc(
      "save_profile",
      {
        p_name: edit.name.trim(),
        p_username: username,
        p_home_city: edit.homeCity?.trim() || null,
        p_visibility: edit.visibility,
      },
      `Names can have up to ${MAX_NAME} characters and cities up to ${MAX_CITY}. Check both and try again.`,
    );
  }

  /**
   * The photo goes up first, to a path made from the coffee's id, so a retry overwrites its own upload. Then one
   * database call saves the coffee and any new cafe together, or finds that it already did.
   */
  async addCoffee(input: NewCoffee): Promise<{ cafeId: string; unranked: boolean }> {
    const id = input.id.toLowerCase();
    const path = this.#photoPath(await this.#userId(), id);
    if (input.photo) await this.#upload(path, input.photo);

    let data: unknown;
    try {
      data = await this.#rpc(
        "add_coffee",
        {
          p_id: id,
          p_drink: input.drink,
          p_flavours: input.flavours,
          p_verdict: input.verdict,
          p_note: input.note.trim(),
          p_photo_path: input.photo ? path : null,
          ...cafeArgs(input.cafe),
        },
        BAD_COFFEE,
      );
    } catch (error) {
      if (input.photo) await this.#discardUnsavedPhoto(error, id, path);
      throw error;
    }

    const { cafe_id: cafeId, unused_photo: unusedPhoto, unranked } = firstRow(data);
    if (typeof cafeId !== "string" || typeof unranked !== "boolean") throw unexpected();
    if (typeof unusedPhoto === "string") await this.#discardPhoto(unusedPhoto);
    return { cafeId, unranked };
  }

  /** The photo changes first. If the rest then fails, trying again finishes the job and leaves no stray file. */
  async updateCoffee(id: string, edit: CoffeeEdit): Promise<void> {
    const path = this.#photoPath(await this.#userId(), id);
    if (edit.photo.kind === "replace") await this.#upload(path, edit.photo.photo);
    if (edit.photo.kind === "remove") await this.#removePhotos([path]);

    const details = { drink: edit.drink, flavours: edit.flavours, verdict: edit.verdict, note: edit.note.trim() };
    const { data, error, status } = await this.#client
      .from("coffees")
      .update(
        edit.photo.kind === "keep" ? details : { ...details, photo_path: edit.photo.kind === "replace" ? path : null },
      )
      .eq("id", id)
      .select("id");
    if (error) throw toRepoError({ ...error, status }, BAD_COFFEE);
    if (data.length === 0) {
      if (edit.photo.kind === "replace") await this.#discardPhoto(path);
      throw new RepoError("not-found", "That coffee has already been deleted. Go back to the map.");
    }
  }

  /** Deleting twice is a no-op, so a retry is safe. The photo goes first, so none is left without a coffee. */
  async deleteCoffee(id: string): Promise<void> {
    await this.#removePhotos([this.#photoPath(await this.#userId(), id)]);
    const { error, status } = await this.#client.from("coffees").delete().eq("id", id);
    if (error) throw toRepoError({ ...error, status }, TRY_AGAIN);
  }

  async createInvite(): Promise<string> {
    await this.#userId();
    const code = await this.#rpc("create_invite", {}, TRY_AGAIN);
    if (typeof code !== "string" || code === "") throw unexpected();
    return code;
  }

  async previewInvite(code: string): Promise<InvitePreview> {
    await this.#userId();
    const { status, inviter_name: inviterName } = firstRow(
      await this.#rpc("preview_invite", { p_code: code }, TRY_AGAIN),
    );
    if (status === "own" || status === "invalid") return { status };
    if ((status === "valid" || status === "already-following") && typeof inviterName === "string") {
      return { status, inviterName };
    }
    throw unexpected();
  }

  async acceptInvite(code: string): Promise<void> {
    await this.#userId();
    await this.#rpc("accept_invite", { p_code: code }, TRY_AGAIN);
  }

  async rankCafe(cafeId: string, position: number): Promise<void> {
    await this.#userId();
    if (!Number.isInteger(position) || position < 0) throw new RepoError("invalid", TRY_AGAIN);
    // Past the end means last, and no list is this long. Beyond it the number would not fit the column.
    await this.#rpc("rank_cafe", { p_cafe: cafeId, p_position: Math.min(position, 1_000_000) }, TRY_AGAIN);
  }

  async setWant(cafe: { id: string } | NewCafe, wanted: boolean): Promise<void> {
    await this.#userId();
    await this.#rpc("set_want", { ...cafeArgs(cafe), p_wanted: wanted }, BAD_PLACE);
  }

  async setLike(coffeeId: string, liked: boolean): Promise<void> {
    await this.#userId();
    await this.#rpc("set_like", { p_coffee: coffeeId, p_liked: liked }, TRY_AGAIN);
  }

  async addComment(input: { id: string; coffeeId: string; text: string }): Promise<void> {
    await this.#userId();
    await this.#rpc(
      "add_comment",
      { p_id: input.id, p_coffee: input.coffeeId, p_text: input.text.trim() },
      `Comments need between 1 and ${MAX_COMMENT} characters. Change it and try again.`,
    );
  }

  async deleteComment(id: string): Promise<void> {
    await this.#userId();
    await this.#rpc("delete_comment", { p_id: id }, TRY_AGAIN);
  }

  async searchPeople(query: string): Promise<PersonResult[]> {
    await this.#userId();
    return toList(await this.#rpc("search_people", { p_query: query }, TRY_AGAIN), parsePerson);
  }

  async loadProfile(username: string): Promise<ProfilePage | null> {
    await this.#userId();
    const data = await this.#rpc("load_profile", { p_username: username }, TRY_AGAIN);
    if (data === null) return null;
    const page = toRecord(data);
    const { followers, following, access } = page;
    if (!isCount(followers) || !isCount(following)) throw unexpected();
    const person = { ...parsePerson(page), followers, following };
    if (access === "hidden") return { ...person, content: { kind: "hidden" } };
    const { cafes, coffees, rankings } = parseContent(toRecord(page.content));
    return {
      ...person,
      content: { kind: "visible", cafes, coffees: await this.#withPhotos(coffees, VIEW_SECONDS), rankings },
    };
  }

  async leaderboard(scope: LeaderboardScope): Promise<LeaderboardRow[]> {
    await this.#userId();
    return toList(
      await this.#rpc(scope === "city" ? "city_leaderboard" : "following_leaderboard", {}, TRY_AGAIN),
      parseBoardRow,
    );
  }

  async follow(id: string): Promise<"following" | "requested"> {
    await this.#userId();
    const relation = await this.#rpc("follow", { p_person: id }, TRY_AGAIN);
    if (relation !== "following" && relation !== "requested") throw unexpected();
    return relation;
  }

  async unfollow(id: string): Promise<void> {
    await this.#userId();
    await this.#rpc("unfollow", { p_person: id }, TRY_AGAIN);
  }

  async answerRequest(id: string, accept: boolean): Promise<void> {
    await this.#userId();
    await this.#rpc("answer_request", { p_person: id, p_accept: accept }, TRY_AGAIN);
  }

  async removeFollower(id: string): Promise<void> {
    await this.#userId();
    await this.#rpc("remove_follower", { p_person: id }, TRY_AGAIN);
  }

  async block(id: string): Promise<void> {
    await this.#userId();
    await this.#rpc("block", { p_person: id }, TRY_AGAIN);
  }

  async unblock(id: string): Promise<void> {
    await this.#userId();
    await this.#rpc("unblock", { p_person: id }, TRY_AGAIN);
  }

  async report({ target, reason }: Report): Promise<void> {
    await this.#userId();
    await this.#rpc("report", { p_kind: target.kind, p_target: target.id, p_reason: reason }, TRY_AGAIN);
  }

  async exportData(): Promise<AccountExport> {
    const [snapshot, comments] = await Promise.all([
      this.#snapshot(EXPORT_SECONDS),
      this.#rpc("my_comments", {}, TRY_AGAIN),
    ]);
    if (!snapshot) throw new RepoError("invalid", "Choose a name first, then try again.");
    const { me } = snapshot;
    const places = new Map(snapshot.cafes.map((cafe) => [cafe.id, toPlace(cafe)]));
    const withPlace = <T>(cafeId: string, build: (cafe: NewCafe) => T): T[] => {
      const cafe = places.get(cafeId);
      return cafe ? [build(cafe)] : [];
    };
    return {
      exportedAt: new Date().toISOString(),
      profile: me,
      following: snapshot.following.map((person) => person.username),
      followers: snapshot.followers.map((person) => person.username),
      rankings: snapshot.rankings
        .filter((ranking) => ranking.userId === me.id)
        .toSorted((a, b) => VERDICTS.indexOf(a.verdict) - VERDICTS.indexOf(b.verdict) || a.position - b.position)
        .flatMap(({ cafeId, verdict, position }) => withPlace(cafeId, (cafe) => ({ cafe, verdict, position }))),
      wants: snapshot.wants.flatMap(({ cafeId, addedAt }) => withPlace(cafeId, (cafe) => ({ cafe, addedAt }))),
      comments: toList(comments, ({ text, created_at: createdAt }) => {
        if (typeof text !== "string") throw unexpected();
        return { text, createdAt: toDate(createdAt) };
      }),
      coffees: snapshot.coffees.flatMap(({ userId, cafeId, ...coffee }) =>
        userId === me.id ? withPlace(cafeId, (cafe) => ({ ...coffee, cafe })) : [],
      ),
    };
  }

  /**
   * Photos first, because only the Storage API can delete them, then everything else in one transaction. Stopping at
   * any point leaves an account that can still sign in, and calling this again carries on from there.
   */
  async deleteAccount(): Promise<void> {
    const userId = await this.#userId();
    const bucket = this.#client.storage.from(BUCKET);
    for (;;) {
      const { data, error } = await bucket.list(userId, { limit: PAGE });
      if (error) throw toRepoError(error, TRY_AGAIN);
      if (data.length === 0) break;
      const removed = await this.#removePhotos(data.map((file) => `${userId}/${file.name}`));
      if (removed === 0) throw toRepoError({ status: 500 }, TRY_AGAIN);
    }
    try {
      await this.#rpc("delete_account", {}, TRY_AGAIN);
    } catch (error) {
      if (error instanceof RepoError && error.code !== "signed-out") {
        throw new RepoError(
          error.code,
          "Your photos are deleted, but your account may not be. Check you are online, then try again to finish.",
          { cause: error },
        );
      }
      throw error;
    }
    // The account is gone. This only clears the session kept on this device, which needs no reply.
    await this.#client.auth.signOut({ scope: "local" });
  }

  /**
   * One call, so the parts agree with each other and no row limit applies. "open" holds public accounts I follow
   * without having been approved: the server sends what their public page shows.
   */
  async #snapshot(photoSeconds: number): Promise<Snapshot | null> {
    await this.#userId();
    const data = toRecord(await this.#rpc("load", {}, TRY_AGAIN));
    if (data.me === null) return null;
    const people = toRecord(data.people);
    const open = toRecord(data.open);
    const mine = parseContent(data);
    const theirs = parseContent(open);
    return {
      me: parseProfile(toRecord(data.me)),
      following: toList(people.following, parseProfile),
      followers: toList(people.followers, parseProfile),
      requests: toList(people.requests, parseProfile),
      requested: toList(people.requested, parseProfile),
      blocked: toList(people.blocked, parseProfile),
      // Someone in my circle can have logged at a row that also has a public view.
      cafes: [...new Map([...mine.cafes, ...theirs.cafes].map((cafe) => [cafe.id, cafe])).values()],
      coffees: await this.#withPhotos([...mine.coffees, ...theirs.coffees].toSorted(newestFirst), photoSeconds),
      rankings: [...mine.rankings, ...theirs.rankings],
      wants: toList(data.wants, parseWant),
      likes: [...toList(data.likes, parseLike), ...toList(open.likes, parseLike)],
      comments: [...toList(data.comments, parseComment), ...toList(open.comments, parseComment)],
    };
  }

  async #withPhotos(stored: StoredCoffee[], seconds: number): Promise<Coffee[]> {
    const urls = await this.#signedUrls(
      stored.flatMap(({ photoPath }) => (photoPath === null ? [] : [photoPath])),
      seconds,
    );
    return stored.map(({ photoPath, ...coffee }) => ({
      ...coffee,
      photoUrl: photoPath === null ? null : (urls.get(photoPath) ?? null),
    }));
  }

  /** If Storage is down the coffees still show, without their photos. */
  async #signedUrls(paths: string[], seconds: number): Promise<ReadonlyMap<string, string>> {
    const pages = Array.from({ length: Math.ceil(paths.length / PAGE) }, (_, index) =>
      paths.slice(index * PAGE, (index + 1) * PAGE),
    );
    const replies = await Promise.all(
      pages.map((page) => this.#client.storage.from(BUCKET).createSignedUrls(page, seconds)),
    );
    return new Map(
      replies.flatMap(({ data }) =>
        (data ?? []).flatMap(({ path, signedUrl }): [string, string][] =>
          path && signedUrl ? [[path, signedUrl]] : [],
        ),
      ),
    );
  }

  /** From the session on this device. It only builds paths and picks out my rows: the server checks the token. */
  async #userId(): Promise<string> {
    const { data, error } = await this.#client.auth.getSession();
    if (error) throw toRepoError(error, TRY_AGAIN);
    if (!data.session) throw signedOut();
    return data.session.user.id;
  }

  async #rpc(name: string, args: Record<string, unknown>, invalid: string): Promise<unknown> {
    const { data, error, status } = await this.#client.rpc(name, args);
    if (error) throw toRepoError({ ...error, status }, invalid);
    return data;
  }

  #photoPath(userId: string, coffeeId: string): string {
    return `${userId}/${coffeeId}.jpg`;
  }

  async #upload(path: string, photo: Blob): Promise<void> {
    const { error } = await this.#client.storage
      .from(BUCKET)
      .upload(path, photo, { contentType: "image/jpeg", upsert: true });
    if (error) throw toRepoError(error, BAD_PHOTO);
  }

  /** Returns how many went. Paths with nothing at them are not an error. */
  async #removePhotos(paths: string[]): Promise<number> {
    const { data, error } = await this.#client.storage.from(BUCKET).remove(paths);
    if (error) throw toRepoError(error, TRY_AGAIN);
    return data.length;
  }

  /**
   * Best effort, after the main result is already decided. A file that stays is visible only to its owner, because
   * no coffee points at it, and goes when they delete their account.
   */
  async #discardPhoto(path: string): Promise<void> {
    await this.#client.storage.from(BUCKET).remove([path]);
  }

  /**
   * Only when the server definitely refused this coffee. After a dropped connection it may have been saved, and an
   * earlier try may have been too, so look before removing.
   */
  async #discardUnsavedPhoto(error: unknown, id: string, path: string): Promise<void> {
    if (!(error instanceof RepoError) || (error.code !== "invalid" && error.code !== "not-found")) return;
    const { data } = await this.#client.from("coffees").select("id").eq("id", id);
    if (data?.length === 0) await this.#discardPhoto(path);
  }
}
