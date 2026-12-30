// GET /api/places?q=&lat=&lng= searches for cafes. With only lat and lng it lists those nearby.
import { coarsen, isLatLng, MAX_QUERY } from "@/lib/places";
import type { LatLng, PlacesResponse } from "@/lib/types";
import { COFFEE_CATEGORIES, parsePhoton } from "./photon";

const PHOTON = "https://photon.komoot.io";
const TIMEOUT_MS = 5000;
const CACHE_SECONDS = 3600;
const NEARBY_KM = "2";
const LIMIT = "20";

function failure(status: number, error: string, headers?: HeadersInit): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** Null when neither is given, "invalid" when they do not make a position. */
function readPosition(params: URLSearchParams): LatLng | null | "invalid" {
  const lat = params.get("lat");
  const lng = params.get("lng");
  if (lat === null && lng === null) return null;
  const decimal = /^-?\d{1,3}(\.\d{1,20})?$/;
  if (lat === null || lng === null || !decimal.test(lat) || !decimal.test(lng)) return "invalid";
  const position = { lat: Number(lat), lng: Number(lng) };
  return isLatLng(position) ? position : "invalid";
}

function photonUrl(q: string | null, at: LatLng | null): URL {
  const url = new URL(q === null ? "/reverse" : "/api", PHOTON);
  if (q !== null) url.searchParams.set("q", q);
  if (at) {
    // Rounded again here: the exact position must not leave our server, whatever the caller sent.
    const rounded = coarsen(at, q === null ? 3 : 2);
    url.searchParams.set("lat", String(rounded.lat));
    url.searchParams.set("lon", String(rounded.lng));
  }
  if (q === null) url.searchParams.set("radius", NEARBY_KM);
  url.searchParams.set("limit", LIMIT);
  url.searchParams.set("lang", "en");
  url.searchParams.set("include", COFFEE_CATEGORIES.join(","));
  return url;
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim() ?? null;
  const at = readPosition(params);
  if (at === "invalid") return failure(400, "lat and lng must be given together, as decimal degrees.");
  if (q === null && at === null) return failure(400, "Give q, or lat and lng.");
  if (q !== null && (q === "" || q.length > MAX_QUERY)) {
    return failure(400, `q must be 1 to ${MAX_QUERY} characters.`);
  }

  let body: unknown;
  try {
    const response = await fetch(photonUrl(q, at), {
      headers: { "User-Agent": "Regulars/0.1 (coffee map app)", Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: CACHE_SECONDS },
    });
    if (response.status === 429 || response.status === 503) {
      return failure(503, "Place search is busy.", { "Retry-After": "60" });
    }
    if (!response.ok) return failure(502, "Place search failed.");
    body = await response.json();
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return timedOut ? failure(504, "Place search timed out.") : failure(502, "Place search could not be reached.");
  }

  const places = parsePhoton(body);
  if (places === null) return failure(502, "Place search sent something unexpected.");
  return Response.json({ places } satisfies PlacesResponse, {
    headers: { "Cache-Control": `public, max-age=${CACHE_SECONDS}` },
  });
}
