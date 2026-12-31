"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { LngLatBounds, type Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LatLng } from "@/lib/types";
import { Cup } from "../cup/cup";
import { MinusIcon, PlusIcon } from "../icons";
import type { CafeView } from "./cafe-view";
import { createMap, type MapStatus } from "./create-map";
import { groupPins, type PinGroup } from "./group-pins";
import { MapMarker } from "./map-marker";
import { FALLBACK_CENTRE } from "./map-style";
import styles from "./map-canvas.module.css";

const START_ZOOM = 12;
const CLOSEST_FIT = 15;
const MAX_ZOOM = 19;
/** Room around a pin, so its cup and name are clear of the edges. */
const MARGIN = 56;
/** Closer to an edge than this and a pin counts as hidden. */
const EDGE = 24;

interface MapCanvasProps {
  cafes: readonly CafeView[];
  selected: string | null;
  onSelect: (key: string) => void;
  onStatus: (status: MapStatus) => void;
  /** Pixels at the bottom of the map that the list panel covers. */
  covered: () => number;
}

export default function MapCanvas({ cafes, selected, onSelect, onStatus, covered }: MapCanvasProps) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [zoom, setZoom] = useState(START_ZOOM);
  const first = useRef(cafes);

  useEffect(() => {
    if (!container.current) return;
    const created = createMap({
      container: container.current,
      center: first.current[0]?.at ?? FALLBACK_CENTRE,
      zoom: START_ZOOM,
      label: "Map of cafés",
      onStatus,
    });
    if (!created) return;
    // Quarter steps, so pins regroup during a pinch without a render on every frame.
    created.map.on("zoom", () => setZoom(Math.round(created.map.getZoom() * 4) / 4));
    setMap(created.map);
    return () => {
      setMap(null);
      created.destroy();
    };
  }, [onStatus]);

  // Show everything the filter leaves, whenever that set changes.
  const places = useMemo(() => cafes.map((cafe) => cafe.at), [cafes]);
  const selectedAt = useMemo(() => cafes.find((cafe) => cafe.key === selected)?.at ?? null, [cafes, selected]);
  const fitted = useRef<string | null>(null);
  useEffect(() => {
    if (!map || places.length === 0) return;
    const signature = places.map(({ lat, lng }) => `${lat},${lng}`).join(";");
    if (fitted.current === signature) return;
    const isFirst = fitted.current === null;
    fitted.current = signature;
    if (isFirst && selectedAt) {
      map.jumpTo({ center: selectedAt, zoom: CLOSEST_FIT - 1 });
      map.panBy([0, covered() / 2], { animate: false });
      return;
    }
    fit(map, places, covered(), !isFirst);
  }, [map, places, selectedAt, covered]);

  // A row tap moves the map only when its pin is out of sight.
  useEffect(() => {
    if (!map || !selectedAt || isVisible(map, selectedAt, covered())) return;
    map.easeTo({ center: selectedAt, offset: [0, -covered() / 2] });
  }, [map, selectedAt, covered]);

  const groups = useMemo(() => groupPins(cafes, zoom, selected), [cafes, zoom, selected]);

  function open(group: PinGroup<CafeView>) {
    if (!map) return;
    if (group.members.length === 1 || map.getZoom() >= MAX_ZOOM - 1) {
      onSelect(group.lead.key);
      return;
    }
    fit(
      map,
      group.members.map((member) => member.at),
      covered(),
      true,
      MAX_ZOOM,
    );
  }

  return (
    <>
      <div className={styles.canvas}>
        <div ref={container} className={styles.fill} />
      </div>
      {map ? (
        <>
          {groups.map((group) => (
            <MapMarker key={group.lead.key} map={map} at={group.lead.at} raised={group.lead.key === selected}>
              <Pin group={group} selected={group.lead.key === selected} onOpen={() => open(group)} />
            </MapMarker>
          ))}
          <div className={styles.zoom}>
            <button type="button" onClick={() => map.zoomIn()}>
              <PlusIcon />
              <span className="visually-hidden">Zoom in</span>
            </button>
            <button type="button" onClick={() => map.zoomOut()}>
              <MinusIcon />
              <span className="visually-hidden">Zoom out</span>
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}

function fit(map: MapLibreMap, places: readonly LatLng[], covered: number, animate: boolean, maxZoom = CLOSEST_FIT) {
  const bounds = new LngLatBounds();
  for (const place of places) bounds.extend(place);
  map.fitBounds(bounds, {
    padding: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: MARGIN + covered },
    maxZoom,
    animate,
  });
}

function isVisible(map: MapLibreMap, at: LatLng, covered: number): boolean {
  const { x, y } = map.project(at);
  const { clientWidth, clientHeight } = map.getContainer();
  return x > EDGE && x < clientWidth - EDGE && y > EDGE && y < clientHeight - covered - EDGE;
}

function Pin({ group, selected, onOpen }: { group: PinGroup<CafeView>; selected: boolean; onOpen: () => void }) {
  const { lead, members } = group;
  const second = members[1];
  return (
    <button type="button" className={styles.pin} aria-pressed={second ? undefined : selected} onClick={onOpen}>
      {second ? <Cup flavours={second.flavours} rim={second.rim} detail="small" className={styles.behind} /> : null}
      <Cup flavours={lead.flavours} rim={lead.rim} detail="small" className={styles.cup} />
      {second ? (
        <>
          <span className={styles.count} aria-hidden="true">
            {members.length}
          </span>
          <span className="visually-hidden">{members.length} cafés, zoom in</span>
        </>
      ) : (
        <span className={selected ? styles.name : "visually-hidden"}>{lead.name}</span>
      )}
    </button>
  );
}
