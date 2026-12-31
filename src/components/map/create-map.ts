import { Map as MapLibreMap, setWorkerUrl, type LngLatLike } from "maplibre-gl";
import { recolour, STYLE_URL } from "./map-style";

export type MapStatus =
  | "loading"
  | "ready"
  /** Pins still work, on a plain background. */
  | "no-tiles"
  /** The browser cannot draw a map at all. */
  | "no-webgl";

/** Slow is not broken, but after this long say something. It clears itself if the tiles arrive later. */
const PATIENCE_MS = 12_000;

interface Options {
  container: HTMLElement;
  center: LngLatLike;
  zoom: number;
  label: string;
  onStatus: (status: MapStatus) => void;
}

/** Null when the browser has no WebGL. Call the returned function to take the map down. */
export function createMap(options: Options): { map: MapLibreMap; destroy: () => void } | null {
  const { container, center, zoom, label, onStatus } = options;
  setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
  let map: MapLibreMap;
  try {
    map = new MapLibreMap({
      container,
      center,
      zoom,
      style: STYLE_URL,
      transformStyle: (_previous, next) => recolour(next),
      // The credit is ours, so that it is there before the map is and even when the map fails.
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 0,
      locale: { "Map.Title": label },
    });
  } catch {
    onStatus("no-webgl");
    return null;
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();

  let drawn = false;
  const timer = setTimeout(() => {
    if (!drawn) onStatus("no-tiles");
  }, PATIENCE_MS);
  map.on("data", (event) => {
    if (drawn || event.dataType !== "source" || !("tile" in event) || !event.tile) return;
    drawn = true;
    onStatus("ready");
  });
  map.on("error", () => {
    // One missing tile among many is not worth a message.
    if (!drawn) onStatus("no-tiles");
  });

  return {
    map,
    destroy: () => {
      clearTimeout(timer);
      map.remove();
    },
  };
}
