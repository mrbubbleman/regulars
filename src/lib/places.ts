// Cafe search from the browser, through our own /api/places route.
import { RepoError } from "./errors";
import { MAX_ADDRESS, MAX_CAFE_NAME, type LatLng, type NewCafe } from "./types";

export const MAX_QUERY = 100;

/**
 * Rounds a position before it goes anywhere. Three decimals is about 100 metres, enough for a list of nearby cafes.
 * Two is about 1 km, enough to prefer local results in a search.
 */
export function coarsen(at: LatLng, decimals: 2 | 3): LatLng {
  return { lat: Number(at.lat.toFixed(decimals)), lng: Number(at.lng.toFixed(decimals)) };
}

export function isLatLng(value: LatLng): boolean {
  return Math.abs(value.lat) <= 90 && Math.abs(value.lng) <= 180;
}

function isPlace(value: unknown): value is NewCafe {
  if (typeof value !== "object" || value === null) return false;
  const place = value as Partial<Record<keyof NewCafe, unknown>>;
  return (
    typeof place.placeRef === "string" &&
    typeof place.name === "string" &&
    place.name.length > 0 &&
    place.name.length <= MAX_CAFE_NAME &&
    (place.address === null || (typeof place.address === "string" && place.address.length <= MAX_ADDRESS)) &&
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    isLatLng({ lat: place.lat, lng: place.lng })
  );
}

const ADD_BY_HAND = "add the café by hand";

function errorFor(status: number): RepoError {
  switch (status) {
    case 400:
      return new RepoError("invalid", `That search did not work. Try a shorter café name, or ${ADD_BY_HAND}.`);
    case 429:
    case 503:
      return new RepoError("rate-limited", `Café search is busy. Wait a minute and try again, or ${ADD_BY_HAND}.`);
    case 504:
      return new RepoError("unavailable", `Café search took too long. Try again, or ${ADD_BY_HAND}.`);
    default:
      return new RepoError("unavailable", `Café search is not working. Try again soon, or ${ADD_BY_HAND}.`);
  }
}

async function request(params: URLSearchParams, signal: AbortSignal): Promise<NewCafe[]> {
  let body: unknown;
  try {
    const response = await fetch(`/api/places?${params}`, { signal });
    if (!response.ok) throw errorFor(response.status);
    body = await response.json();
  } catch (error) {
    if (signal.aborted || error instanceof RepoError) throw error;
    if (error instanceof SyntaxError) throw errorFor(502);
    throw new RepoError("offline", `Could not reach café search. Check your connection, or ${ADD_BY_HAND}.`, {
      cause: error,
    });
  }
  const places = typeof body === "object" && body !== null && "places" in body ? body.places : null;
  if (!Array.isArray(places)) throw errorFor(502);
  return places.filter(isPlace);
}

function locate(params: URLSearchParams, at: LatLng): void {
  params.set("lat", String(at.lat));
  params.set("lng", String(at.lng));
}

/** Rough distance, good for ordering places a few kilometres apart. */
function distance(from: LatLng, to: LatLng): number {
  return Math.hypot(to.lat - from.lat, (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180));
}

export async function searchPlaces(query: string, near: LatLng | null, signal: AbortSignal): Promise<NewCafe[]> {
  const q = query.trim();
  if (q === "") return [];
  const params = new URLSearchParams({ q });
  if (near) locate(params, coarsen(near, 2));
  return request(params, signal);
}

export async function nearbyPlaces(at: LatLng, signal: AbortSignal): Promise<NewCafe[]> {
  const params = new URLSearchParams();
  locate(params, coarsen(at, 3));
  const places = await request(params, signal);
  // The server only knew the rounded position, so put them in the right order here.
  return places.sort((a, b) => distance(at, a) - distance(at, b));
}
