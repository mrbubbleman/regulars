import { RepoError } from "@/lib/errors";
import type { LatLng } from "@/lib/types";

const TIMEOUT_MS = 10_000;
/** A few minutes old is fine for listing cafés. */
const MAX_AGE_MS = 120_000;

/** Asks the browser where we are. Only call it from a tap. Rejects with a message fit to show. */
export function locate(): Promise<LatLng> {
  return new Promise((resolve, reject) => {
    const unavailable = () =>
      reject(new RepoError("unavailable", "Your location could not be found. Search by name, or try again."));
    if (!("geolocation" in navigator)) {
      unavailable();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      (error) => {
        if (error.code !== error.PERMISSION_DENIED) {
          unavailable();
          return;
        }
        reject(
          new RepoError(
            "unavailable",
            "Location is turned off for this site. Search by name, or allow it in your browser settings.",
          ),
        );
      },
      { timeout: TIMEOUT_MS, maximumAge: MAX_AGE_MS },
    );
  });
}

const METRES_PER_DEGREE = 111_320;

/** Good to a few metres over a town. */
export function metresBetween(from: LatLng, to: LatLng): number {
  const east = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180);
  return Math.hypot(to.lat - from.lat, east) * METRES_PER_DEGREE;
}
