// Turns failures from Supabase's Data API, Storage and Auth into messages people can act on.
import { RepoError } from "./errors";

/** The parts we use of PostgrestError, StorageError and AuthError. None of them share a type. */
interface Failure {
  message: string;
  status: number;
  code: string;
}

function read(error: unknown): Failure {
  const source = typeof error === "object" && error !== null ? (error as Record<string, unknown>) : {};
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  // Storage can answer HTTP 400 and put the real status in statusCode.
  const status = Number(source.statusCode) || Number(source.status) || 0;
  return { message: text(source.message), status, code: text(source.code) };
}

/** Raised by name in the migration. */
const RAISED: Readonly<Record<string, () => RepoError>> = {
  "cafe-not-found": () => new RepoError("not-found", "That café is no longer on your map. Choose it again."),
  "coffee-elsewhere": () =>
    new RepoError("invalid", "This coffee was already saved at another café. Go back to the map to see it."),
  "coffee-not-found": () =>
    new RepoError("not-found", "That coffee is no longer there. Go back and reload to see the latest."),
  "comment-elsewhere": () => new RepoError("invalid", "This comment could not be saved. Copy it and start a new one."),
  "person-not-found": () => new RepoError("not-found", "That person is not on Regulars. Check the username."),
  "follow-self": () => new RepoError("invalid", "That is you. Choose someone else to follow."),
  "block-self": () => new RepoError("invalid", "That is you. Choose someone else to block."),
  "not-ranked": () => new RepoError("not-found", "That café is not in your ranking. Log a coffee there first."),
  "username-taken": () => new RepoError("username-taken", "That username is taken. Try another one."),
  "too-many": () =>
    new RepoError("rate-limited", "You have done that many times in a short while. Wait a while, then try again."),
  "no-profile": () => new RepoError("invalid", "Choose a name first, then try again."),
  "signed-out": () => signedOut(),
  "invite-invalid": () =>
    new RepoError("invite-invalid", "This invite has expired or the link is wrong. Ask your friend for a new one."),
  "invite-own": () => new RepoError("invite-own", "This is your own invite. Send it to a friend instead."),
};

export function signedOut(cause?: unknown): RepoError {
  return new RepoError("signed-out", "You are signed out. Sign in again to carry on.", { cause });
}

/** `invalid` is what to say when the server understood the request and refused what was in it. */
export function toRepoError(error: unknown, invalid: string): RepoError {
  if (error instanceof RepoError) return error;
  const { message, status, code } = read(error);

  const raised = code === "P0001" ? RAISED[message] : undefined;
  if (raised) return raised();
  // Nothing came back at all: no connection, or our own time limit ran out.
  if (status === 0) {
    return new RepoError("offline", "The connection dropped. Check you are online, then try again.", { cause: error });
  }
  // 23503 is a row with no profile to belong to, and 42501 a refused write: both mean the account has gone.
  if (status === 401 || code === "23503" || code === "42501" || status === 403) return signedOut(error);
  if (status === 429) {
    return new RepoError("rate-limited", "That was too many tries in a row. Wait a minute, then try again.", {
      cause: error,
    });
  }
  if (status >= 400 && status < 500 && status !== 404 && status !== 408 && code !== "P0001") {
    return new RepoError("invalid", invalid, { cause: error });
  }
  return new RepoError("unavailable", "Regulars is having trouble. Wait a moment, then try again.", { cause: error });
}
