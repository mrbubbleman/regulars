import { Cup } from "../cup/cup";
import styles from "./loading-rows.module.css";

/** Empty cups waiting to be filled. */
export function LoadingRows({ label, rows = 5 }: { label: string; rows?: number }) {
  return (
    <div role="status">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className={styles.row}>
          <Cup flavours={[]} rim="none" detail="small" className={styles.cup} />
          <span />
        </div>
      ))}
    </div>
  );
}
