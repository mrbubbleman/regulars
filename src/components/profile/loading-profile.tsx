import { Cup } from "../cup/cup";
import { LoadingRows } from "../ui/loading-rows";
import styles from "./profile.module.css";

export function LoadingProfile({ label }: { label: string }) {
  return (
    <>
      <div className={styles.head}>
        <Cup flavours={[]} rim="none" detail="large" className={styles.palate} />
        <div className={styles.unread} aria-hidden="true">
          <span />
          <span />
        </div>
      </div>
      <LoadingRows label={label} />
    </>
  );
}
