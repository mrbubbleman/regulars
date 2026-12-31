"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { useRepo } from "@/lib/repo";
import type { Snapshot } from "@/lib/types";
import { FilterIcon } from "../icons";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { LoadingRows } from "../ui/loading-rows";
import { Message } from "../ui/message";
import { Segmented } from "../ui/segmented";
import { viewOf } from "../view";
import { count, moreForScores } from "../words";
import { CafeList } from "./cafe-list";
import { filterCount, LISTS, NO_FILTERS, readFilters, viewCafes, type Filters, type List } from "./cafe-view";
import type { MapStatus } from "./create-map";
import { CupKey } from "./cup-key";
import { FilterSheet } from "./filter-sheet";
import { MapCredit } from "./map-credit";
import { ListPanel, type PanelHeight } from "./list-panel";
import styles from "./map-screen.module.css";

const MapCanvas = dynamic(() => import("./map-canvas"), { ssr: false });

const LIST_LABELS: Record<List, string> = {
  everyone: "Everyone",
  been: "Been",
  want: "Want to try",
  "for-you": "For you",
};

/** What the order is, and what the scores are. */
const ORDER: Record<List, string> = {
  everyone: "latest first",
  been: "best first",
  want: "last added first",
  "for-you": "best bet first",
};

const MAP_TROUBLE: Record<Exclude<MapStatus, "loading" | "ready">, string> = {
  "no-tiles": "The map background did not load. The pins and the list still work.",
  "no-webgl": "This browser cannot draw the map. The list has every café.",
};

/** Keeps the address in step, so coming back or reloading finds the same view. */
function updateAddress(changes: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [name, value] of Object.entries(changes)) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
  window.history.replaceState(null, "", params.size > 0 ? `/map?${params}` : "/map");
}

export function MapScreen() {
  const { state } = useRepo();
  const [height, setHeight] = useState<PanelHeight>("half");
  return (
    <div
      className={styles.screen}
      data-height={height}
      data-map={state.status === "ready" || state.status === "loading" ? undefined : "none"}
    >
      <h1 className="visually-hidden">Map</h1>
      {state.status === "ready" ? (
        <Cafes snapshot={state.snapshot} height={height} onHeight={setHeight} />
      ) : (
        <ListPanel height={height} onHeight={setHeight} overMap={state.status === "loading"}>
          <div className={styles.waiting}>
            <Gate loading={<LoadingRows label="Getting your cafés" />}>{() => null}</Gate>
          </div>
        </ListPanel>
      )}
    </div>
  );
}

interface CafesProps {
  snapshot: Snapshot;
  height: PanelHeight;
  onHeight: (height: PanelHeight) => void;
}

function Cafes({ snapshot, height, onHeight }: CafesProps) {
  const params = useSearchParams();
  const [list, setList] = useState<List>(() => LISTS.find((name) => name === params.get("show")) ?? "everyone");
  const [filters, setFilters] = useState<Filters>(() => readFilters(new URLSearchParams(params)));
  const [selected, setSelected] = useState(() => params.get("cafe"));
  const [isFiltering, setIsFiltering] = useState(false);
  const [mapStatus, setMapStatus] = useState<MapStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const map = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const view = viewOf(snapshot);
  const cafes = useMemo(() => viewCafes(snapshot, list, filters), [snapshot, list, filters]);
  // The list answers the tap first. The pins may follow a moment later.
  const pins = useDeferredValue(cafes);
  const active = filterCount(filters);
  const locked = list === "been" && view.myList.length > 0 ? moreForScores(view.myList.length, { isMe: true }) : null;

  // Measured when it is needed, because the panel sits beside the map on a wide screen and over it on a phone.
  const covered = useCallback(() => {
    const over = panel.current?.getBoundingClientRect();
    const under = map.current?.getBoundingClientRect();
    if (!over || !under || over.right <= under.left) return 0;
    return Math.max(0, under.bottom - over.top);
  }, []);

  function select(key: string | null) {
    setSelected(key);
    updateAddress({ cafe: key });
  }

  function choose(next: List) {
    setList(next);
    updateAddress({ show: next === "everyone" ? null : next });
  }

  function filter(next: Filters) {
    setFilters(next);
    updateAddress({
      drink: next.drinks.join(","),
      flavour: next.flavours.join(","),
      verdict: next.verdicts.join(","),
    });
  }

  function selectFromMap(key: string) {
    select(key);
    if (height === "peek") onHeight("half");
    const name = cafes.find((cafe) => cafe.key === key)?.name;
    if (name) setAnnouncement(`${name} selected in the list`);
  }

  return (
    <>
      <ListPanel ref={panel} height={height} onHeight={onHeight} overMap={mapStatus !== "no-webgl"}>
        <div className={styles.controls}>
          <Segmented
            legend="Which cafés to show"
            name="list"
            options={LISTS.map((value) => ({ value, label: LIST_LABELS[value] }))}
            value={list}
            onChange={choose}
          />
          <div className={styles.line}>
            <p role="status">
              {count(cafes.length, "café")}
              {cafes.length > 1 ? `, ${ORDER[list]}` : null}
            </p>
            <CupKey />
            <button
              type="button"
              className={styles.filter}
              data-active={active > 0}
              onClick={() => setIsFiltering(true)}
            >
              <FilterIcon />
              Filter
              {active > 0 ? (
                <span className={styles.active}>
                  {active}
                  <span className="visually-hidden"> on</span>
                </span>
              ) : null}
            </button>
          </div>
          {locked ? <p className={styles.locked}>{locked}</p> : null}
        </div>
        {mapStatus === "no-tiles" || mapStatus === "no-webgl" ? (
          <div className={styles.trouble}>
            <Message text={MAP_TROUBLE[mapStatus]}>
              {mapStatus === "no-tiles" ? (
                <button
                  type="button"
                  className={button.quiet}
                  onClick={() => {
                    setMapStatus("loading");
                    setAttempt((number) => number + 1);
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
          list={list}
          isFiltered={active > 0}
          selected={selected}
          wanted={view.wanted}
          onSelect={select}
          onEveryone={() => choose("everyone")}
          onClear={() => filter(NO_FILTERS)}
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
      {isFiltering ? (
        <FilterSheet filters={filters} found={cafes.length} onChange={filter} onClose={() => setIsFiltering(false)} />
      ) : null}
    </>
  );
}
