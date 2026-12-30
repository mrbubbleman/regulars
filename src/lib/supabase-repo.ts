// Live mode data access. Who may see or change what is decided by the policies in supabase/migrations, not here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { RepoError } from "./errors";
import { FLAVOUR_BY_ID, type FlavourId } from "./flavours";
import { signedOut, toRepoError } from "./supabase-errors";
import { newestFirst } from "./taste";
import {
  DRINKS,
  MAX_FLAVOURS,
  MAX_NAME,
  MAX_NOTE,
  type AccountExport,
  type Cafe,
  type Coffee,
  type CoffeeEdit,
  type Drink,
  type InvitePreview,
  type NewCoffee,
  type Profile,
  type Repo,
  type Snapshot,
} from "./types";

const BUCKET = "coffee-photos";
/** The most rows Supabase returns by default, and the most files Storage lists or removes at once. */
const PAGE = 1000;
const VIEW_SECONDS = 60 * 60;
/** Long enough to download the photos in an export. */
const EXPORT_SECONDS = 24 * 60 * 60;

const TRY_AGAIN = "That did not work. Reload the page and try again.";
const BAD_COFFEE = `Check the drink, 1 to ${MAX_FLAVOURS} flavours and a note of up to ${MAX_NOTE} characters, then save again.`;
const BAD_PHOTO = "That photo could not be used. Choose another one, or save without it.";

type StoredCoffee = Omit<Coffee, "photoUrl"> & { photoPath: string | null };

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

function parseProfile({ id, name }: Record<string, unknown>): Profile {
  if (typeof id !== "string" || typeof name !== "string") throw unexpected();
  return { id, name };
}

function parseCafe({ id, place_ref: placeRef, name, address, lat, lng }: Record<string, unknown>): Cafe {
  if (typeof id !== "string" || typeof name !== "string" || typeof lat !== "number" || typeof lng !== "number") {
    throw unexpected();
  }
  if (!isTextOrNull(placeRef) || !isTextOrNull(address)) throw unexpected();
  return { id, placeRef, name, address, lat, lng };
}

function parseCoffee(row: Record<string, unknown>): StoredCoffee {
  const { id, user_id: userId, cafe_id: cafeId, drink, flavours, go_back: goBack, note } = row;
  const { photo_path: photoPath, had_at: hadAt } = row;
  if (typeof id !== "string" || typeof userId !== "string" || typeof cafeId !== "string") throw unexpected();
  if (!isDrink(drink) || !Array.isArray(flavours) || !flavours.every(isFlavour)) throw unexpected();
  if (typeof goBack !== "boolean" || typeof note !== "string" || !isTextOrNull(photoPath)) throw unexpected();
  if (typeof hadAt !== "string" || Number.isNaN(Date.parse(hadAt))) throw unexpected();
  return { id, userId, cafeId, drink, flavours, goBack, note, photoPath, hadAt: new Date(hadAt).toISOString() };
}

function firstRow(data: unknown): Record<string, unknown> {
  const row: unknown = Array.isArray(data) ? data[0] : null;
  if (!isRecord(row)) throw unexpected();
  return row;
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

  async setName(name: string): Promise<void> {
    await this.#userId();
    await this.#rpc(
      "set_name",
      { p_name: name.trim() },
      `Names need between 1 and ${MAX_NAME} characters. Change it and try again.`,
    );
  }

  /**
   * The photo goes up first, to a path made from the coffee's id, so a retry overwrites its own upload. Then one
   * database call saves the coffee and any new cafe together, or finds that it already did.
   */
  async addCoffee(input: NewCoffee): Promise<{ cafeId: string }> {
    const id = input.id.toLowerCase();
    const path = this.#photoPath(await this.#userId(), id);
    const place = "id" in input.cafe ? null : input.cafe;
    if (input.photo) await this.#upload(path, input.photo);

    let data: unknown;
    try {
      data = await this.#rpc(
        "add_coffee",
        {
          p_id: id,
          p_drink: input.drink,
          p_flavours: input.flavours,
          p_go_back: input.goBack,
          p_note: input.note.trim(),
          p_photo_path: input.photo ? path : null,
          p_cafe_id: "id" in input.cafe ? input.cafe.id : null,
          p_place_ref: place?.placeRef ?? null,
          p_cafe_name: place?.name.trim() ?? null,
          p_address: place?.address?.trim() || null,
          p_lat: place?.lat ?? null,
          p_lng: place?.lng ?? null,
        },
        BAD_COFFEE,
      );
    } catch (error) {
      if (input.photo) await this.#discardUnsavedPhoto(error, id, path);
      throw error;
    }

    const { cafe_id: cafeId, unused_photo: unusedPhoto } = firstRow(data);
    if (typeof cafeId !== "string") throw unexpected();
    if (typeof unusedPhoto === "string") await this.#discardPhoto(unusedPhoto);
    return { cafeId };
  }

  /** The photo changes first. If the rest then fails, trying again finishes the job and leaves no stray file. */
  async updateCoffee(id: string, edit: CoffeeEdit): Promise<void> {
    const path = this.#photoPath(await this.#userId(), id);
    if (edit.photo.kind === "replace") await this.#upload(path, edit.photo.photo);
    if (edit.photo.kind === "remove") await this.#removePhotos([path]);

    const details = { drink: edit.drink, flavours: edit.flavours, go_back: edit.goBack, note: edit.note.trim() };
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
    if ((status === "valid" || status === "already-friends") && typeof inviterName === "string") {
      return { status, inviterName };
    }
    throw unexpected();
  }

  async acceptInvite(code: string): Promise<void> {
    await this.#userId();
    await this.#rpc("accept_invite", { p_code: code }, TRY_AGAIN);
  }

  async removeFriend(id: string): Promise<void> {
    await this.#userId();
    await this.#rpc("remove_friend", { p_friend: id }, TRY_AGAIN);
  }

  async exportData(): Promise<AccountExport> {
    const snapshot = await this.#snapshot(EXPORT_SECONDS);
    if (!snapshot) throw new RepoError("invalid", "Choose a name first, then try again.");
    const { me, friends, cafes, coffees } = snapshot;
    const cafeById = new Map(cafes.map((cafe) => [cafe.id, cafe]));
    return {
      exportedAt: new Date().toISOString(),
      profile: me,
      friends: friends.map((friend) => friend.name),
      coffees: coffees.flatMap(({ userId, cafeId, ...coffee }) => {
        const cafe = cafeById.get(cafeId);
        if (userId !== me.id || !cafe) return [];
        const { placeRef, name, address, lat, lng } = cafe;
        return [{ ...coffee, cafe: { placeRef, name, address, lat, lng } }];
      }),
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

  async #snapshot(photoSeconds: number): Promise<Snapshot | null> {
    const userId = await this.#userId();
    const [profiles, cafes, stored] = await Promise.all([
      this.#all("profiles", "id, name", parseProfile),
      this.#all("cafes", "id, place_ref, name, address, lat, lng", parseCafe),
      this.#all("coffees", "id, user_id, cafe_id, drink, flavours, go_back, note, photo_path, had_at", parseCoffee),
    ]);
    const me = profiles.find((profile) => profile.id === userId);
    if (!me) return null;

    // Three requests can straddle someone else's change, so drop a coffee whose cafe or person did not arrive.
    const people = new Set(profiles.map((profile) => profile.id));
    const places = new Set(cafes.map((cafe) => cafe.id));
    const visible = stored.filter((coffee) => people.has(coffee.userId) && places.has(coffee.cafeId));
    const urls = await this.#signedUrls(
      visible.flatMap(({ photoPath }) => (photoPath === null ? [] : [photoPath])),
      photoSeconds,
    );
    return {
      me,
      friends: profiles.filter((profile) => profile !== me),
      cafes,
      coffees: visible
        .map(({ photoPath, ...coffee }) => ({
          ...coffee,
          photoUrl: photoPath === null ? null : (urls.get(photoPath) ?? null),
        }))
        .sort(newestFirst),
    };
  }

  /**
   * Every row I may see. The server caps each reply, at a limit a project can change, so this carries on until the
   * count says there is no more. Paging by id rather than by offset means rows added meanwhile cannot shift a page.
   */
  async #all<T>(
    table: "profiles" | "cafes" | "coffees",
    columns: string,
    parse: (row: Record<string, unknown>) => T,
  ): Promise<T[]> {
    const items: T[] = [];
    let after: string | null = null;
    for (;;) {
      const query = this.#client.from(table).select(columns, { count: "exact" }).order("id").limit(PAGE);
      const { data, error, status, count } = await (after === null ? query : query.gt("id", after));
      if (error) throw toRepoError({ ...error, status }, TRY_AGAIN);
      const rows: unknown[] = data;
      for (const row of rows) {
        if (!isRecord(row) || typeof row.id !== "string") throw unexpected();
        items.push(parse(row));
        after = row.id;
      }
      if (rows.length === 0 || (count !== null && rows.length >= count)) return items;
    }
  }

  /** One request for all of them. If Storage is down the coffees still show, without their photos. */
  async #signedUrls(paths: string[], seconds: number): Promise<ReadonlyMap<string, string>> {
    if (paths.length === 0) return new Map();
    const { data } = await this.#client.storage.from(BUCKET).createSignedUrls(paths, seconds);
    return new Map(
      (data ?? []).flatMap(({ path, signedUrl }): [string, string][] => (path && signedUrl ? [[path, signedUrl]] : [])),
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
