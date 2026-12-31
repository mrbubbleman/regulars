"use client";

import { useEffect, useRef, useState } from "react";
import { nearbyPlaces } from "@/lib/places";
import { toRepoError } from "@/lib/repo";
import type { Cafe, LatLng, NewCafe } from "@/lib/types";
import { MAX_CAFE_NAME } from "@/lib/types";
import { LocateIcon, SearchIcon } from "../icons";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import { isNear, matching, nearestFirst, optionKey, withoutKnown, type CafeOption } from "./cafe-options";
import styles from "./cafe-dialog.module.css";
import { locate } from "./locate";
import { PlaceForm } from "./place-form";
import { usePlaceSearch, type SearchState } from "./use-place-search";

type Nearby =
  | { status: "off" }
  | { status: "locating" }
  | { status: "found"; here: LatLng; places: NewCafe[]; trouble: string | null }
  | { status: "failed"; message: string };

interface CafeDialogProps {
  /** Which of the two buttons opened it. Only "near" asks for a location straight away. */
  start: "search" | "near";
  known: readonly Cafe[];
  onChoose: (cafe: CafeOption) => void;
  onClose: () => void;
}

export function CafeDialog({ start, known, onChoose, onClose }: CafeDialogProps) {
  const [query, setQuery] = useState("");
  const [byHand, setByHand] = useState(false);
  const [nearby, setNearby] = useState<Nearby>({ status: "off" });
  const { state: results, search } = usePlaceSearch();
  const closing = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const here = nearby.status === "found" ? nearby.here : null;

  async function findNearby(signal: AbortSignal) {
    setNearby({ status: "locating" });
    let at: LatLng;
    try {
      at = await locate();
    } catch (error) {
      if (!signal.aborted) setNearby({ status: "failed", message: toRepoError(error).message });
      return;
    }
    try {
      const places = await nearbyPlaces(at, signal);
      setNearby({ status: "found", here: at, places, trouble: null });
    } catch (error) {
      // Cafés already on the map can still be sorted by distance.
      if (!signal.aborted) {
        setNearby({ status: "found", here: at, places: [], trouble: toRepoError(error).message });
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    closing.current = controller;
    // Deferred a tick, so the dialog is open and has finished placing focus.
    const timer = setTimeout(() => {
      if (start === "near") void findNearby(controller.signal);
      else input.current?.focus();
    });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [start]);

  if (byHand) {
    return (
      <Dialog title="Add a café by hand" size="sheet" onClose={onClose}>
        <PlaceForm
          name={query.trim().slice(0, MAX_CAFE_NAME)}
          centre={here ?? known[0] ?? null}
          onChoose={onChoose}
          onBack={() => setByHand(false)}
        />
      </Dialog>
    );
  }

  const searching = query.trim() !== "";
  // Cafés already listed as near you are not repeated underneath.
  const elsewhere = here ? known.filter((cafe) => !isNear(cafe, here)) : known;
  return (
    <Dialog title="Choose a café" size="sheet" onClose={onClose}>
      <div className={styles.search}>
        <SearchIcon />
        <input
          ref={input}
          type="search"
          aria-label="Café name"
          placeholder="Café name or street"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            search(event.target.value, here ?? known[0] ?? null);
          }}
        />
      </div>
      {searching ? (
        <SearchResults
          query={query}
          known={known}
          results={results}
          onChoose={onChoose}
          onRetry={() => search(query, here ?? known[0] ?? null)}
        />
      ) : (
        <>
          <NearbyCafes
            nearby={nearby}
            known={known}
            onChoose={onChoose}
            onLocate={() => void findNearby(closing.current?.signal ?? new AbortController().signal)}
          />
          {elsewhere.length > 0 ? <Options title="On your map" cafes={elsewhere} onChoose={onChoose} /> : null}
        </>
      )}
      <div className={styles.byHand}>
        <p>Not listed?</p>
        <button type="button" className={button.secondary} onClick={() => setByHand(true)}>
          Add it by hand
        </button>
      </div>
    </Dialog>
  );
}

interface SearchResultsProps {
  query: string;
  known: readonly Cafe[];
  results: SearchState;
  onChoose: (cafe: CafeOption) => void;
  onRetry: () => void;
}

function SearchResults({ query, known, results, onChoose, onRetry }: SearchResultsProps) {
  const mine = matching(known, query);
  const others = "places" in results ? withoutKnown(results.places, known) : [];
  const count = mine.length + others.length;
  return (
    <>
      {mine.length > 0 ? <Options title="On your map" cafes={mine} onChoose={onChoose} /> : null}
      {others.length > 0 ? <Options title="Other cafés" cafes={others} onChoose={onChoose} /> : null}
      {results.status === "failed" ? (
        <div className={styles.trouble}>
          <Message text={results.message}>
            <button type="button" className={button.quiet} onClick={onRetry}>
              Try again
            </button>
          </Message>
        </div>
      ) : null}
      <p className={count > 0 && results.status === "found" ? "visually-hidden" : styles.status} role="status">
        {results.status === "searching" ? "Searching" : null}
        {results.status === "found" && count === 0
          ? `No café found for “${query.trim()}”. Check the spelling, or add it by hand.`
          : null}
        {results.status === "found" && count > 0 ? `${count} ${count === 1 ? "café" : "cafés"} found` : null}
      </p>
    </>
  );
}

interface NearbyCafesProps {
  nearby: Nearby;
  known: readonly Cafe[];
  onChoose: (cafe: CafeOption) => void;
  onLocate: () => void;
}

function NearbyCafes({ nearby, known, onChoose, onLocate }: NearbyCafesProps) {
  switch (nearby.status) {
    case "off":
      return (
        <button type="button" className={`${button.secondary} ${button.wide}`} onClick={onLocate}>
          <LocateIcon />
          Use my location
        </button>
      );
    case "locating":
      return (
        <p className={styles.status} role="status">
          Looking for cafés near you
        </p>
      );
    case "failed":
      return (
        <Message text={nearby.message}>
          <button type="button" className={button.quiet} onClick={onLocate}>
            Try again
          </button>
        </Message>
      );
    case "found": {
      const cafes = nearestFirst(known, nearby.places, nearby.here);
      return (
        <>
          {nearby.trouble ? <Message text={nearby.trouble} /> : null}
          {cafes.length > 0 ? <Options title="Near you" cafes={cafes} onChoose={onChoose} /> : null}
          {cafes.length === 0 && !nearby.trouble ? (
            <p className={styles.status}>No cafés found near you. Search by name, or add one by hand.</p>
          ) : null}
        </>
      );
    }
  }
}

interface OptionsProps {
  title: string;
  cafes: readonly CafeOption[];
  onChoose: (cafe: CafeOption) => void;
}

function Options({ title, cafes, onChoose }: OptionsProps) {
  return (
    <section className={styles.options}>
      <h3>{title}</h3>
      <ul>
        {cafes.map((cafe) => (
          <li key={optionKey(cafe)}>
            <button type="button" onClick={() => onChoose(cafe)}>
              <span>{cafe.name}</span>
              {cafe.address ? <span className={styles.address}>{cafe.address}</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
