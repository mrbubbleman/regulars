/** An email that is on its way. */
export interface SentEmail {
  email: string;
  /** Milliseconds, as Date.now() gives them. */
  sentAt: number;
}

const KEY = "regulars:sent-email";
/** Supabase's codes last an hour unless the project says otherwise. */
const LASTS_MS = 3_600_000;
/** Supabase sends one email a minute to each address. */
const WAIT_MS = 60_000;

export function secondsToWait(sentAt: number, now: number): number {
  return Math.min(WAIT_MS / 1000, Math.max(0, Math.ceil((sentAt + WAIT_MS - now) / 1000)));
}

export function parseSentEmail(json: string | null, now: number): SentEmail | null {
  if (json === null) return null;
  try {
    const value: unknown = JSON.parse(json);
    if (typeof value !== "object" || value === null || !("email" in value) || !("sentAt" in value)) return null;
    const { email, sentAt } = value;
    if (typeof email !== "string" || typeof sentAt !== "number") return null;
    return sentAt <= now && now - sentAt < LASTS_MS ? { email, sentAt } : null;
  } catch {
    return null;
  }
}

/**
 * Phones often drop this page while someone is in their email, and the code is no use without the address. Kept for
 * this tab only. If storage is blocked they type the address again.
 */
export function readSentEmail(): SentEmail | null {
  try {
    return parseSentEmail(window.sessionStorage.getItem(KEY), Date.now());
  } catch {
    return null;
  }
}

export function keepSentEmail(sent: SentEmail | null): boolean {
  try {
    if (sent) window.sessionStorage.setItem(KEY, JSON.stringify(sent));
    else window.sessionStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}
