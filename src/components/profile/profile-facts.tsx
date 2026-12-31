import type { TasteMatch } from "@/lib/types";
import { count } from "../words";
import styles from "./profile.module.css";

interface ProfileFactsProps {
  /** Null on my own page, and where there are no coffees to compare. */
  match: { percent: TasteMatch["percent"]; reason: string } | null;
  streak: number;
}

/** The match always with its reason. Nothing is said about a streak of none. */
export function ProfileFacts({ match, streak }: ProfileFactsProps) {
  if (!match && streak === 0) return null;
  return (
    <div className={styles.facts}>
      {match ? (
        match.percent === null ? (
          <p>{match.reason}</p>
        ) : (
          <p className={styles.match}>
            <strong>{match.percent}%</strong>
            <span>
              <b>match.</b> {match.reason}
            </span>
          </p>
        )
      ) : null}
      {streak > 0 ? (
        <p>
          <b>{count(streak, "week")} in a row</b> with a coffee
        </p>
      ) : null}
    </div>
  );
}
