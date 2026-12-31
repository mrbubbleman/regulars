/** A path on this site, or the feed. A crafted link must not send someone elsewhere once they have signed in. */
export function safePath(value: string | null, origin: string): string {
  if (!value?.startsWith("/") || !URL.canParse(value, origin)) return "/";
  // URL reads "//host" and "/\host" as another site.
  const url = new URL(value, origin);
  return url.origin === origin ? url.pathname + url.search : "/";
}

/** The page someone was after when they were asked to sign in. */
export function wantedPath(address: string): string {
  const url = new URL(address);
  if (url.pathname !== "/sign-in") return url.pathname + url.search;
  const path = safePath(url.searchParams.get("returnTo"), url.origin);
  return path.startsWith("/sign-in") ? "/" : path;
}

/** Supabase puts what went wrong with an emailed link in the fragment. Null when there is nothing to say. */
export function linkProblem(hash: string): string | null {
  const parameters = new URLSearchParams(hash.replace(/^#/, ""));
  if (parameters.get("error_code") === "otp_expired") {
    return "That link has expired or was used already. Ask for a new one below.";
  }
  if (parameters.has("error") || parameters.has("error_code")) {
    return "That link did not sign you in. Ask for a new one below.";
  }
  return null;
}
