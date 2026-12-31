"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { Marker, type Map as MapLibreMap } from "maplibre-gl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LatLng } from "@/lib/types";
import { Cup } from "../cup/cup";
import { NudgeIcon } from "../icons";
import { createMap, type MapStatus } from "../map/create-map";
import { MapCredit } from "../map/map-credit";
import styles from "./place-picker.module.css";

const ZOOM = 16;
/** One press of an arrow, in pixels. Zooming in makes it finer. */
const NUDGE = 16;

const NUDGES = [
  { towards: "up", x: 0, y: -NUDGE },
  { towards: "left", x: -NUDGE, y: 0 },
  { towards: "right", x: NUDGE, y: 0 },
  { towards: "down", x: 0, y: NUDGE },
] as const;

interface PlacePickerProps {
  pin: LatLng | null;
  /** Where the map opens. The pin waits here until it is moved. */
  centre: LatLng;
  onMove: (at: LatLng) => void;
}

export default function PlacePicker({ pin, centre, onMove }: PlacePickerProps) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [status, setStatus] = useState<MapStatus>("loading");
  const [start] = useState(pin ?? centre);
  const at = pin ?? start;

  const move = useEffectEvent(onMove);
  useEffect(() => {
    if (!container.current) return;
    const created = createMap({
      container: container.current,
      center: start,
      zoom: ZOOM,
      label: "Map for placing the café",
      onStatus: setStatus,
    });
    if (!created) return;
    created.map.on("click", ({ lngLat }) => move({ lat: lngLat.lat, lng: lngLat.wrap().lng }));
    setMap(created.map);
    return () => {
      setMap(null);
      created.destroy();
    };
  }, [start]);

  // Follow the pin when it moves out of sight, such as after using the location.
  useEffect(() => {
    if (map && !map.getBounds().contains(at)) map.easeTo({ center: at });
  }, [map, at]);

  function nudge(x: number, y: number) {
    if (!map) return;
    const point = map.project(at);
    const { lat, lng } = map.unproject([point.x + x, point.y + y]);
    onMove({ lat, lng });
  }

  if (status === "no-webgl") {
    return <p className={styles.trouble}>This browser cannot draw the map. Use your location to place the café.</p>;
  }
  return (
    <div>
      <div className={styles.frame}>
        <div ref={container} className={styles.map} />
        {map ? <DraggablePin map={map} at={at} placed={pin !== null} onMove={onMove} /> : null}
        <div className={styles.credit}>
          <MapCredit />
        </div>
      </div>
      {status === "no-tiles" ? (
        <p className={styles.trouble}>The map background did not load. Using your location is the surest way.</p>
      ) : null}
      <div className={styles.nudges} role="group" aria-label="Move the pin">
        {NUDGES.map(({ towards, x, y }) => (
          <button key={towards} type="button" onClick={() => nudge(x, y)}>
            <NudgeIcon towards={towards} />
            <span className="visually-hidden">Move the pin {towards}</span>
          </button>
        ))}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {pin ? `Pin at ${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)}` : null}
      </p>
    </div>
  );
}

interface DraggablePinProps {
  map: MapLibreMap;
  at: LatLng;
  placed: boolean;
  onMove: (at: LatLng) => void;
}

function DraggablePin({ map, at, placed, onMove }: DraggablePinProps) {
  const [element] = useState(() => document.createElement("div"));
  const [marker] = useState(() => new Marker({ element, draggable: true }));
  const move = useEffectEvent(onMove);

  useEffect(() => {
    marker.setLngLat(at);
  }, [marker, at]);

  useEffect(() => {
    marker.addTo(map);
    const { unsubscribe } = marker.on("dragend", () => {
      const { lat, lng } = marker.getLngLat();
      move({ lat, lng });
    });
    return () => {
      unsubscribe();
      marker.remove();
    };
  }, [marker, map]);

  return createPortal(
    <span className={styles.pin}>
      <Cup flavours={[]} rim={placed ? "once" : "undecided"} detail="small" />
    </span>,
    element,
  );
}
