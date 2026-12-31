import type { Metadata } from "next";
import { preconnect } from "react-dom";
import { MapScreen } from "@/components/map/map-screen";
import { TILES_ORIGIN } from "@/components/map/tiles";

export const metadata: Metadata = { title: "Map" };

export default function MapPage() {
  // The map is loaded after the list, so the connection can be ready by then.
  preconnect(TILES_ORIGIN, { crossOrigin: "anonymous" });

  return (
    <main id="content">
      <MapScreen />
    </main>
  );
}
