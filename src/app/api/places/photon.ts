// Turns a Photon response (GeoJSON) into cafes. https://github.com/komoot/photon/blob/master/docs/api-v1.md
import { isLatLng } from "@/lib/places";
import { MAX_ADDRESS, MAX_CAFE_NAME, type NewCafe } from "@/lib/types";

/** OpenStreetMap tags for places that serve coffee, as Photon categories. */
export const COFFEE_CATEGORIES = ["osm.amenity.cafe", "osm.shop.coffee"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(value: unknown, max: number): string | null {
  return typeof value === "string" ? value.trim().slice(0, max).trim() || null : null;
}

function toCafe(feature: unknown): NewCafe | null {
  if (!isRecord(feature) || !isRecord(feature.properties) || !isRecord(feature.geometry)) return null;
  const { properties } = feature;
  const { coordinates } = feature.geometry;
  if (!Array.isArray(coordinates)) return null;
  const [lng, lat]: unknown[] = coordinates;
  if (typeof lat !== "number" || typeof lng !== "number" || !isLatLng({ lat, lng })) return null;

  const { osm_type: type, osm_id: id } = properties;
  if (type !== "N" && type !== "W" && type !== "R") return null;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
  // Asked for already, but checked again in case the filter is ever ignored.
  if (!COFFEE_CATEGORIES.includes(`osm.${String(properties.osm_key)}.${String(properties.osm_value)}`)) return null;
  const name = text(properties.name, MAX_CAFE_NAME);
  if (name === null) return null;

  const part = (key: string) => text(properties[key], MAX_ADDRESS);
  const street = [part("housenumber"), part("street")].filter(Boolean).join(" ");
  const town = part("city") ?? part("county") ?? part("state");
  const address = text([street, town].filter(Boolean).join(", "), MAX_ADDRESS);
  return { placeRef: `osm:${type}${id}`, name, address, lat, lng };
}

/** Null when the body is not a Photon result at all. Single results that make no sense are dropped. */
export function parsePhoton(body: unknown): NewCafe[] | null {
  if (!isRecord(body) || !Array.isArray(body.features)) return null;
  const byPlace = new Map<string, NewCafe>();
  for (const feature of body.features) {
    const cafe = toCafe(feature);
    if (!cafe?.placeRef) continue;
    // Some cafes are mapped twice. Always keeping the same one means friends end up with the same reference.
    const key = `${cafe.name}\n${cafe.address ?? cafe.placeRef}`;
    const seen = byPlace.get(key);
    if (!seen?.placeRef || cafe.placeRef < seen.placeRef) byPlace.set(key, cafe);
  }
  return [...byPlace.values()];
}
