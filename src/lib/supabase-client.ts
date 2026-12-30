// Live mode: the Supabase client, and signing in by email.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { RepoError } from "./errors";
import { toRepoError } from "./supabase-errors";
import { SupabaseRepo } from "./supabase-repo";
import type { Auth, Repo } from "./types";

/** Long enough for a photo on a slow connection. Without a limit, a dead one would leave "Saving" up for ever. */
const TIMEOUT_MS = 30_000;

const fetchWithTimeout: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
};

/** Only ever a path on this site, so a crafted returnTo cannot send a signed-in person elsewhere. */
function redirectUrl(returnTo: string): string {
  const { origin } = window.location;
  // URL reads "//host" and "/\host" as another site, which the origin check then catches.
  const url = returnTo.startsWith("/") && URL.canParse(returnTo, origin) ? new URL(returnTo, origin) : null;
  if (url?.origin !== origin) return `${origin}/`;
  // Supabase adds the session as the fragment.
  url.hash = "";
  return url.href;
}

class SupabaseAuth implements Auth {
  readonly #client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.#client = client;
  }

  subscribe(listener: (state: { userId: string } | null) => void): () => void {
    let active = true;
    // Undefined until the first call. Token refreshes repeat the same person and are not changes.
    let last: string | null | undefined;
    const { data } = this.#client.auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      if (userId === last) return;
      last = userId;
      // Supabase holds a lock while it calls back, and listeners go on to load data, which needs that lock.
      setTimeout(() => {
        if (active) listener(userId === null ? null : { userId });
      }, 0);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }

  async sendEmail(email: string, returnTo: string): Promise<void> {
    const { error } = await this.#client.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectUrl(returnTo) },
    });
    if (!error) return;
    if (error.status === 429) {
      throw new RepoError("rate-limited", "An email was sent a moment ago. Check your inbox, or wait a minute.", {
        cause: error,
      });
    }
    if (error.code === "email_address_not_authorized") {
      throw new RepoError("unavailable", "This site cannot send email to that address yet. Ask whoever runs it.", {
        cause: error,
      });
    }
    throw toRepoError(error, "That email address did not work. Check it and try again.");
  }

  async verifyCode(email: string, code: string): Promise<void> {
    const token = code.replace(/\s/g, "");
    const wrong = "That code is wrong or has expired. Check it, or ask for a new email.";
    if (!/^\d{6}$/.test(token)) throw new RepoError("invalid", "The code is 6 digits. Check the email and try again.");
    const { error } = await this.#client.auth.verifyOtp({ email: email.trim(), token, type: "email" });
    // A wrong code comes back as 403, which elsewhere means signed out.
    if (error?.code === "otp_expired") throw new RepoError("invalid", wrong, { cause: error });
    if (error) throw toRepoError(error, wrong);
  }

  /** This device only. It works offline, because the session is removed here before the server is told. */
  async signOut(): Promise<void> {
    const { error } = await this.#client.auth.signOut({ scope: "local" });
    if (!error) return;
    const { data } = await this.#client.auth.getSession();
    if (data.session) throw toRepoError(error, "You could not be signed out. Try again.");
  }
}

/** Browser only: the session lives in localStorage. */
export function createSupabase(url: string, key: string): { repo: Repo; auth: Auth } {
  const client = createClient(url, key, {
    auth: {
      // The emailed link must work in whichever browser opens it. PKCE needs a secret kept in the one that asked.
      flowType: "implicit",
      detectSessionInUrl: true,
    },
    // The built-in retries hold back the offline message for 7 seconds.
    db: { retry: false },
    global: { fetch: fetchWithTimeout },
  });
  return { repo: new SupabaseRepo(client), auth: new SupabaseAuth(client) };
}
