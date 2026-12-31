import { useEffect, useRef, useState } from "react";
import { searchPlaces } from "@/lib/places";
import { toRepoError } from "@/lib/repo";
import type { LatLng, NewCafe } from "@/lib/types";

const PAUSE_MS = 300;
const SHORTEST_QUERY = 2;

export type SearchState =
  | { status: "idle" }
  /** Earlier results stay up while the next ones arrive, so the list does not blink. */
  | { status: "searching"; places: NewCafe[] }
  | { status: "found"; places: NewCafe[] }
  | { status: "failed"; message: string };

export function usePlaceSearch() {
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => () => cancel.current?.(), []);

  function search(query: string, near: LatLng | null) {
    cancel.current?.();
    if (query.trim().length < SHORTEST_QUERY) {
      setState({ status: "idle" });
      return;
    }
    setState((now) => ({ status: "searching", places: "places" in now ? now.places : [] }));
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchPlaces(query, near, controller.signal).then(
        (places) => {
          if (!controller.signal.aborted) setState({ status: "found", places });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setState({ status: "failed", message: toRepoError(error).message });
        },
      );
    }, PAUSE_MS);
    cancel.current = () => {
      clearTimeout(timer);
      controller.abort();
    };
  }

  return { state, search };
}
