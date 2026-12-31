import Link from "next/link";
import type { ReactNode } from "react";
import { tasteProfile } from "@/lib/taste";
import type { Coffee, Profile } from "@/lib/types";
import { Cup } from "../cup/cup";
import styles from "./profile.module.css";

interface ProfileHeadProps {
  person: Profile;
  /** Empty when they are hidden from me, and then so is the cup. */
  coffees: readonly Coffee[];
  counts: readonly { number: number; label: string; href?: string }[];
  /** Beside the name, such as a menu. */
  corner?: ReactNode;
  children?: ReactNode;
}

export function ProfileHead({ person, coffees, counts, corner, children }: ProfileHeadProps) {
  return (
    <header className={styles.head}>
      <Cup flavours={tasteProfile(coffees)} rim="none" detail="large" className={styles.palate} />
      <div className={styles.who}>
        <h1>{person.name}</h1>
        <p>@{person.username}</p>
        {person.homeCity ? <p>{person.homeCity}</p> : null}
      </div>
      {corner ? <div className={styles.corner}>{corner}</div> : null}
      <ul className={styles.counts}>
        {counts.map(({ number, label, href }) => (
          <li key={label}>
            {href ? (
              <Link href={href}>
                <strong>{number}</strong> {label}
              </Link>
            ) : (
              <p>
                <strong>{number}</strong> {label}
              </p>
            )}
          </li>
        ))}
      </ul>
      {children}
    </header>
  );
}
