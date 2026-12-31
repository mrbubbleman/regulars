"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RepoError } from "./errors";
import type { Auth, DemoRepository, Repo, Snapshot } from "./types";

export type RepoState =
  | { status: "loading" }
  /** Live mode only. */
  | { status: "signed-out"; auth: Auth }
  | { status: "failed"; error: RepoError; retry: () => void }
  /** Signed in with no name chosen yet. In the demo it means the account was deleted. */
  | { status: "no-profile"; repo: Repo }
  | { status: "ready"; repo: Repo; snapshot: Snapshot };

/** Something small, such as a like, that shows before it is saved. */
export interface Change {
  apply: (snapshot: Snapshot) => Snapshot;
  save: (repo: Repo) => Promise<unknown>;
  /** What to say if it does not save, such as "Your like was not saved." The reason is added. */
  failed: string;
}

export interface Notice {
  kind: "done" | "failed";
  text: string;
}

interface RepoContextValue {
  state: RepoState;
  /** Goes up with everything read again, so pages with data of their own know to ask again too. */
  revision: number;
  /** Reads everything again. Resolves once the new state is on its way to the screen, and never rejects. */
  refresh: () => Promise<Snapshot | null>;
  /** Shows a change at once and saves it. If that fails it is undone and a notice says why. True when it was saved. */
  act: (change: Change) => Promise<boolean>;
  notice: Notice | null;
  setNotice: (notice: Notice | null) => void;
  /** Null outside the demo. */
  demo: DemoRepository | null;
  /** Null in the demo, which has nobody to sign in. */
  auth: Auth | null;
}

const RepoContext = createContext<RepoContextValue | null>(null);

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export function toRepoError(error: unknown): RepoError {
  if (error instanceof RepoError) return error;
  return new RepoError("unavailable", "Something went wrong on our side. Reload the page and try again.", {
    cause: error,
  });
}

function browserStorage(): Storage {
  try {
    return window.localStorage;
  } catch (cause) {
    throw new RepoError("unavailable", "This browser is blocking storage. Allow it for this site, then reload.", {
      cause,
    });
  }
}

type Connection = { kind: "demo"; repo: DemoRepository } | { kind: "live"; repo: Repo; auth: Auth };

let live: Promise<Connection> | null = null;

/** One per page load: a second Supabase client would compete with the first for the session. */
function connectLive(url: string, key: string): Promise<Connection> {
  live ??= import("./supabase-client").then(
    ({ createSupabase }) => ({ kind: "live" as const, ...createSupabase(url, key) }),
    (cause: unknown) => {
      live = null;
      throw new RepoError("offline", "Regulars did not finish loading. Check you are online, then try again.", {
        cause,
      });
    },
  );
  return live;
}

/** Each side is loaded on demand, so neither mode downloads the other. */
async function connect(): Promise<Connection> {
  if (supabaseUrl && supabaseKey) return connectLive(supabaseUrl, supabaseKey);
  const storage = browserStorage();
  const { DemoRepo } = await import("./demo-repo");
  return { kind: "demo", repo: new DemoRepo(storage) };
}

type Loaded =
  | { status: "loading" }
  | { status: "failed"; error: RepoError }
  | { status: "signed-out"; auth: Auth }
  | { status: "loaded"; snapshot: Snapshot | null };

async function read(connection: Connection): Promise<Loaded> {
  try {
    return { status: "loaded", snapshot: await connection.repo.load() };
  } catch (error) {
    const reason = toRepoError(error);
    if (connection.kind === "demo" || reason.code !== "signed-out") return { status: "failed", error: reason };
    try {
      // The server no longer takes this session. Left here, it would hide the next sign-in by the same person.
      await connection.auth.signOut();
    } catch (cause) {
      return { status: "failed", error: toRepoError(cause) };
    }
    return { status: "signed-out", auth: connection.auth };
  }
}

export function RepoProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  /** Changes on screen that are still being saved, oldest first. */
  const [unsaved, setUnsaved] = useState<readonly Change[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Saves and reads take turns, so an older answer never lands on top of a newer one. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** Goes up when someone signs in or out, so an answer meant for the person before is dropped. */
  const session = useRef(0);

  const inTurn = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const result = queue.current.then(work);
    queue.current = result.catch(() => undefined);
    return result;
  }, []);

  const refresh = useCallback(async () => {
    if (!connection) return null;
    const asked = session.current;
    const next = await inTurn(() => read(connection));
    if (asked !== session.current) return null;
    if (next.status === "failed" && connection.kind === "live") {
      setNotice({ kind: "failed", text: next.error.message });
      // What is on screen is a little old, which beats an error page.
      setLoaded((now) => (now.status === "loaded" ? now : next));
    } else {
      setLoaded(next);
    }
    setRevision((count) => count + 1);
    return next.status === "loaded" ? next.snapshot : null;
  }, [connection, inTurn]);

  const act = useCallback(
    (change: Change) => {
      if (!connection) return Promise.resolve(false);
      const asked = session.current;
      const settle = () => setUnsaved((list) => list.filter((other) => other !== change));
      setNotice(null);
      setUnsaved((list) => [...list, change]);
      return inTurn(async () => {
        try {
          await change.save(connection.repo);
        } catch (error) {
          settle();
          setNotice({ kind: "failed", text: `${change.failed} ${toRepoError(error).message}` });
          return false;
        }
        const next = await read(connection);
        settle();
        if (asked !== session.current) return true;
        // It is saved. If only the reading failed, keep what is on screen instead of an error page.
        setLoaded((now) =>
          next.status === "failed" && now.status === "loaded" && now.snapshot
            ? { ...now, snapshot: change.apply(now.snapshot) }
            : next,
        );
        setRevision((count) => count + 1);
        return true;
      });
    },
    [connection, inTurn],
  );

  // After mounting, because the server can see neither localStorage nor the session. Both sides render the loading
  // state first.
  useEffect(() => {
    let current = true;
    let unsubscribe: (() => void) | null = null;
    const load = async (from: Connection) => {
      const asked = session.current;
      const next = await inTurn(() => read(from));
      if (current && asked === session.current) setLoaded(next);
    };
    connect().then(
      (made) => {
        if (!current) return;
        setConnection(made);
        if (made.kind === "demo") {
          void load(made);
          return;
        }
        unsubscribe = made.auth.subscribe((person) => {
          session.current += 1;
          setUnsaved([]);
          setLoaded(person ? { status: "loading" } : { status: "signed-out", auth: made.auth });
          if (person) void load(made);
        });
      },
      (error: unknown) => {
        if (current) setLoaded({ status: "failed", error: toRepoError(error) });
      },
    );
    return () => {
      current = false;
      unsubscribe?.();
    };
  }, [attempt, inTurn]);

  const state = useMemo((): RepoState => {
    if (loaded.status === "failed") {
      const retry = () => {
        setLoaded({ status: "loading" });
        setAttempt((count) => count + 1);
      };
      return { status: "failed", error: loaded.error, retry };
    }
    if (loaded.status !== "loaded") return loaded;
    if (!connection) return { status: "loading" };
    const { repo } = connection;
    if (loaded.snapshot === null) return { status: "no-profile", repo };
    const snapshot = unsaved.reduce((shown, change) => change.apply(shown), loaded.snapshot);
    return { status: "ready", repo, snapshot };
  }, [connection, loaded, unsaved]);

  const value = useMemo(
    () => ({
      state,
      revision,
      refresh,
      act,
      notice,
      setNotice,
      demo: connection?.kind === "demo" ? connection.repo : null,
      auth: connection?.kind === "live" ? connection.auth : null,
    }),
    [state, revision, refresh, act, notice, connection],
  );
  return <RepoContext value={value}>{children}</RepoContext>;
}

export function useRepo(): RepoContextValue {
  const value = use(RepoContext);
  if (!value) throw new Error("useRepo needs a RepoProvider above it.");
  return value;
}
