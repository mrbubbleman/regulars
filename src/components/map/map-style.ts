import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { TILES_ORIGIN } from "./tiles";

export const STYLE_URL = `${TILES_ORIGIN}/styles/positron`;

/** Bristol. Only used when there is nothing on the map yet. */
export const FALLBACK_CENTRE = { lat: 51.4545, lng: -2.5936 };

/** Reads a colour from tokens.css, since the map is drawn on a canvas. */
function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Positron in our palette. It runs before the first tile is drawn, so the old colours never flash. */
export function recolour(style: StyleSpecification): StyleSpecification {
  const land = token("--map-land");
  const water = token("--map-water");
  const park = token("--map-park");
  const building = token("--map-building");
  const road = token("--map-road");
  const edge = token("--line");
  const text = token("--ink-soft");

  function repaint(layer: LayerSpecification): LayerSpecification[] {
    const { id } = layer;
    if (/^boundary|shield|^landuse_residential$/.test(id)) return [];
    if (layer.type === "background") return [{ ...layer, paint: { ...layer.paint, "background-color": land } }];
    if (layer.type === "fill") {
      const colour = id === "water" ? water : /park|wood/.test(id) ? park : id === "building" ? building : land;
      const paint = { ...layer.paint, "fill-color": colour };
      return [{ ...layer, paint: id === "building" ? { ...paint, "fill-outline-color": edge } : paint }];
    }
    if (layer.type === "line") {
      const colour = id.startsWith("waterway") ? water : /inner|minor|path/.test(id) ? road : edge;
      return [{ ...layer, paint: { ...layer.paint, "line-color": colour } }];
    }
    if (layer.type === "symbol") {
      return [
        {
          ...layer,
          // Positron sets its districts in capitals, which shout over the café names.
          layout: { ...layer.layout, "text-transform": "none", "text-letter-spacing": 0 },
          paint: { ...layer.paint, "text-color": text, "text-halo-color": land },
        },
      ];
    }
    return [layer];
  }

  return { ...style, layers: style.layers.flatMap(repaint) };
}
