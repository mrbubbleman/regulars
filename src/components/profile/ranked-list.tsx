import Link from "next/link";
import type { ReactNode } from "react";
import type { FlavourWeight, Verdict } from "@/lib/types";
import { Cup } from "../cup/cup";
import { VerdictMark } from "../icons";
import { Score } from "../ui/score";
import type { RankedCafe } from "../view";
import styles from "./ranked-list.module.css";

export interface RankedRow extends RankedCafe {
  name: string;
  address: string | null;
  flavours: readonly FlavourWeight[];
  score: number | null;
  /** Null when the café has no page I can open. */
  href: string | null;
  isCurrent?: boolean;
  action?: ReactNode;
}

interface RankedListProps {
  rows: readonly RankedRow[];
  /** The verdict in the words of whoever's list it is. */
  words: (verdict: Verdict) => string;
}

/** A numbered list of cafés, best first. A line says where one verdict ends and the next begins. */
export function RankedList({ rows, words }: RankedListProps) {
  return (
    <ol className={styles.list}>
      {rows.map((row, index) => (
        <li key={row.key} value={row.place} data-current={row.isCurrent}>
          {rows[index - 1]?.verdict === row.verdict ? null : (
            <p className={styles.verdict}>
              <VerdictMark verdict={row.verdict} />
              {words(row.verdict)}
            </p>
          )}
          <div className={styles.row}>
            <span className={styles.place}>{row.place}</span>
            <Cup flavours={row.flavours} rim={row.verdict} detail="small" className={styles.cup} />
            <div className={styles.text}>
              {row.href ? <Link href={row.href}>{row.name}</Link> : <strong>{row.name}</strong>}
              {row.address ? <p>{row.address}</p> : null}
              {row.action}
            </div>
            {row.score === null ? null : <Score value={row.score} />}
          </div>
        </li>
      ))}
    </ol>
  );
}
