import styles from "./map-credit.module.css";

/** Required by the map data. It is ours rather than MapLibre's, so it shows even when the map does not. */
export function MapCredit() {
  return (
    <p className={styles.credit}>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        © OpenStreetMap
      </a>
      <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
        OpenFreeMap
      </a>
      <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">
        © OpenMapTiles
      </a>
    </p>
  );
}
