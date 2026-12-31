import { preconnect } from "react-dom";
import { MapScreen } from "@/components/map/map-screen";
import { TILES_ORIGIN } from "@/components/map/tiles";

export default function MapPage() {
  // The map is loaded after the list, so the connection can be ready by then.
  preconnect(TILES_ORIGIN, { crossOrigin: "anonymous" });

  return (
    <main>
      <MapScreen />
    </main>
  );
}
