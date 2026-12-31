import Link from "next/link";
import type { ReactNode } from "react";
import type { Profile, Snapshot } from "@/lib/types";
import { personHref } from "../view";
import { PersonCup } from "./person-cup";
import styles from "./person-row.module.css";

interface PersonRowProps {
  person: Profile;
  snapshot: Snapshot;
  /** Under the name, after the username. */
  detail?: ReactNode;
  /** Before the cup, such as a place on the leaderboard. */
  before?: ReactNode;
  children?: ReactNode;
}

export function PersonRow({ person, snapshot, detail, before, children }: PersonRowProps) {
  const isMe = person.id === snapshot.me.id;
  return (
    <div className={styles.row}>
      {before}
      <PersonCup person={person} snapshot={snapshot} className={styles.cup} />
      <div className={styles.text}>
        <Link href={isMe ? "/you" : personHref(person.username)} className={styles.name}>
          {isMe ? "You" : person.name}
        </Link>
        <p>@{person.username}</p>
        {detail ? <p className={styles.detail}>{detail}</p> : null}
      </div>
      {children}
    </div>
  );
}
