export type RepoErrorCode =
  | "offline"
  | "signed-out"
  | "invalid"
  | "not-found"
  | "invite-invalid"
  | "invite-own"
  | "username-taken"
  | "rate-limited"
  | "storage-full"
  | "unavailable";

/** The message says what happened and what to do next, and is shown to people as it is. */
export class RepoError extends Error {
  override readonly name = "RepoError";
  constructor(
    readonly code: RepoErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
