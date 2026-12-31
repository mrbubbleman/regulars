import { evenly } from "../cup/crema";
import { Cup } from "../cup/cup";
import styles from "./wordmark.module.css";

/** The name with its cup, which is all the branding there is. */
export function Wordmark() {
  return (
    <span className={styles.wordmark}>
      <Cup flavours={evenly(["chocolate", "caramel", "creamy"])} rim="back" detail="small" className={styles.cup} />
      Regulars
    </span>
  );
}
