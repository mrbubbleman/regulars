"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useRepo } from "@/lib/repo";
import type { Snapshot } from "@/lib/types";
import { TickIcon } from "../icons";
import button from "../ui/button.module.css";
import { Message } from "../ui/message";
import { CafeList, LoadingList } from "./cafe-list";
import { FILTERS, viewCafes, type Filter } from "./cafe-view";
import type { MapStatus } from "./create-map";
import { DemoLabel } from "./demo-label";
import { MapCredit } from "./map-credit";
import { ListPanel, type PanelHeight } from "./list-panel";
import styles from "./map-screen.module.css";

const MapCanvas = dynamic(() => import("./map-canvas"), { ssr: false });

const NOTICE_MS = 6000;

const FILTER_LABELS: Record<Filter, string> = { everyone: "Everyone", me: "Just me", new: "New to me" };

const MAP_TROUBLE: Record<Exclude<MapStatus, "loading" | "ready">, string> = {
  "no-tiles": "The map background did not load. The pins and the list still work.",
  "no-webgl": "This browser cannot draw the map. The list has every café.",
};

/** Keeps the address in step, so coming back or reloading finds the same view. */
function updateAddress(changes: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) params.delete(name);
    else params.set(name, value);
  }
  window.history.replaceState(null, "", params.size > 0 ? `/?${params}` : "/");
}

export function MapScreen() {
  const { state } = useRepo();
  const params = useSearchParams();
  const [filter, setFilter] = useState<Filter>(() => FILTERS.find((name) => name === params.get("show")) ?? "everyone");
  const [selected, setSelected] = useState(() => params.get("cafe"));
  const [justSaved, setJustSaved] = useState(() => params.has("saved"));
  const [height, setHeight] = useState<PanelHeight>("half");

  useEffect(() => {
    if (!justSaved) return;
    updateAddress({ saved: null });
    const timer = setTimeout(() => setJustSaved(false), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [justSaved]);

  function select(key: string | null) {
    setSelected(key);
    updateAddress({ cafe: key });
  }

  function choose(next: Filter) {
    setFilter(next);
    updateAddress({ show: next === "everyone" ? null : next });
  }

  return (
    <div
      className={styles.screen}
      data-height={height}
      data-map={state.status === "ready" || state.status === "loading" ? undefined : "none"}
    >
      <header className={styles.header}>
        <h1 className={styles.wordmark}>Regulars</h1>
        <DemoLabel onReset={() => select(null)} />
      </header>
      {state.status === "ready" ? (
        <Cafes
          snapshot={state.snapshot}
          filter={filter}
          onFilter={choose}
          selected={selected}
          onSelect={select}
          height={height}
          onHeight={setHeight}
        />
      ) : (
        <ListPanel height={height} onHeight={setHeight} overMap={state.status === "loading"}>
          <div className={styles.waiting}>
            {state.status === "loading" ? <LoadingList /> : null}
            {state.status === "live-pending" ? (
              <p>Signing in is not available yet. Run Regulars without the Supabase keys to use the demo.</p>
            ) : null}
            {state.status === "no-profile" ? (
              <p>There is no one here any more. Reset the demo to start again.</p>
            ) : null}
            {state.status === "failed" ? (
              <Message text={state.error.message}>
                <button type="button" className={button.quiet} onClick={state.retry}>
                  Try again
                </button>
              </Message>
            ) : null}
          </div>
        </ListPanel>
      )}
      <div className={styles.bar}>
        <Link href="/add" className={`${button.primary} ${button.wide}`}>
          Log a coffee
        </Link>
      </div>
      <div className={styles.notice} role="status">
        {justSaved ? (
          <p>
            <TickIcon />
            Coffee saved
          </p>
        ) : null}
      </div>
    </div>
  );
}

interface CafesProps {
  snapshot: Snapshot;
  filter: Filter;
  onFilter: (filter: Filter) => void;
  selected: string | null;
  onSelect: (key: string | null) => void;
  height: PanelHeight;
  onHeight: (height: PanelHeight) => void;
}

function Cafes({ snapshot, filter, onFilter, selected, onSelect, height, onHeight }: CafesProps) {
  const [mapStatus, setMapStatus] = useState<MapStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const map = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const cafes = useMemo(() => viewCafes(snapshot, filter), [snapshot, filter]);
  // The list answers the tap first. The pins may follow a moment later.
  const pins = useDeferredValue(cafes);

  // Measured when it is needed, because the panel sits beside the map on a wide screen and over it on a phone.
  const covered = useCallback(() => {
    const over = panel.current?.getBoundingClientRect();
    const under = map.current?.getBoundingClientRect();
    if (!over || !under || over.right <= under.left) return 0;
    return Math.max(0, under.bottom - over.top);
  }, []);

  function selectFromMap(key: string) {
    onSelect(key);
    if (height === "peek") onHeight("half");
    const name = cafes.find((cafe) => cafe.key === key)?.name;
    if (name) setAnnouncement(`${name} selected in the list`);
  }

  return (
    <>
      <ListPanel ref={panel} height={height} onHeight={onHeight} overMap={mapStatus !== "no-webgl"}>
        <fieldset className={styles.filters}>
          <legend className="visually-hidden">Show cafés from</legend>
          {FILTERS.map((name) => (
            <label key={name}>
              <input type="radio" name="filter" checked={filter === name} onChange={() => onFilter(name)} />
              <span>{FILTER_LABELS[name]}</span>
            </label>
          ))}
        </fieldset>
        {mapStatus === "no-tiles" || mapStatus === "no-webgl" ? (
          <div className={styles.trouble}>
            <Message text={MAP_TROUBLE[mapStatus]}>
              {mapStatus === "no-tiles" ? (
                <button
                  type="button"
                  className={button.quiet}
                  onClick={() => {
                    setMapStatus("loading");
                    setAttempt((count) => count + 1);
                  }}
                >
                  Try again
                </button>
              ) : null}
            </Message>
          </div>
        ) : null}
        <CafeList
          cafes={cafes}
          filter={filter}
          selected={selected}
          onSelect={onSelect}
          onEveryone={() => onFilter("everyone")}
        />
      </ListPanel>
      <section className={styles.map} ref={map} aria-label="Map" data-status={mapStatus}>
        <MapCanvas
          key={attempt}
          cafes={pins}
          selected={selected}
          onSelect={selectFromMap}
          onStatus={setMapStatus}
          covered={covered}
        />
        <div className={styles.credit}>
          <MapCredit />
        </div>
      </section>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </>
  );
}
