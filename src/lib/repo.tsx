"use client";

import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { RepoError } from "./errors";
import type { DemoRepository, Repo, Snapshot } from "./types";

export type RepoState =
  | { status: "loading" }
  /** Keys are set, but the signed-in screens are not built yet. */
  | { status: "live-pending" }
  | { status: "failed"; error: RepoError; retry: () => void }
  /** There is no profile, which in the demo means the account was deleted. */
  | { status: "no-profile"; repo: Repo }
  | { status: "ready"; repo: Repo; snapshot: Snapshot };

interface RepoContextValue {
  state: RepoState;
  /** Reads everything again. Resolves once the new state is on its way to the screen, and never rejects. */
  refresh: () => Promise<Snapshot | null>;
  /** Null outside the demo. */
  demo: DemoRepository | null;
}

const RepoContext = createContext<RepoContextValue | null>(null);

const isLive =
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) && Boolean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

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

type Loaded =
  | { status: "loading" }
  | { status: "failed"; error: RepoError }
  | { status: "loaded"; demo: DemoRepository; snapshot: Snapshot | null };

async function readDemo(known: DemoRepository | null): Promise<Loaded> {
  try {
    const storage = browserStorage();
    // Loaded on demand, so live mode never downloads the sample data.
    const demo = known ?? new (await import("./demo-repo")).DemoRepo(storage);
    return { status: "loaded", demo, snapshot: await demo.load() };
  } catch (error) {
    return { status: "failed", error: toRepoError(error) };
  }
}

export function RepoProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const demo = loaded.status === "loaded" ? loaded.demo : null;

  const refresh = useCallback(async () => {
    const next = await readDemo(demo);
    setLoaded(next);
    return next.status === "loaded" ? next.snapshot : null;
  }, [demo]);

  // After mounting, because the server cannot see localStorage. Both sides render the loading state first.
  useEffect(() => {
    if (isLive) return;
    let current = true;
    void readDemo(null).then((next) => {
      if (current) setLoaded(next);
    });
    return () => {
      current = false;
    };
  }, []);

  const state = useMemo((): RepoState => {
    if (isLive) return { status: "live-pending" };
    if (loaded.status === "loading") return loaded;
    if (loaded.status === "failed") {
      const retry = () => {
        setLoaded({ status: "loading" });
        void readDemo(null).then(setLoaded);
      };
      return { status: "failed", error: loaded.error, retry };
    }
    if (loaded.snapshot === null) return { status: "no-profile", repo: loaded.demo };
    return { status: "ready", repo: loaded.demo, snapshot: loaded.snapshot };
  }, [loaded]);

  const value = useMemo(() => ({ state, refresh, demo }), [state, refresh, demo]);
  return <RepoContext value={value}>{children}</RepoContext>;
}

export function useRepo(): RepoContextValue {
  const value = use(RepoContext);
  if (!value) throw new Error("useRepo needs a RepoProvider above it.");
  return value;
}
