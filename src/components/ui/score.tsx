import styles from "./score.module.css";

/** Always one decimal, in ink. What it means is said beside it, never by colour. */
export function Score({ value, label = "Score" }: { value: number; label?: string }) {
  return (
    <span className={styles.score}>
      <span className="visually-hidden">{label} </span>
      {value.toFixed(1)}
    </span>
  );
}
