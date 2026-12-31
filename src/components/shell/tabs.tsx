"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useRepo } from "@/lib/repo";
import { BoardIcon, FeedIcon, MapIcon, PlusIcon } from "../icons";
import { PersonCup } from "../people/person-cup";
import { count } from "../words";
import { DemoLabel } from "./demo-label";
import styles from "./tabs.module.css";
import { Wordmark } from "./wordmark";

/** Pages that belong to a tab without being it. */
const INSIDE = {
  feed: /^\/($|coffee\/)/,
  map: /^\/(map|cafe\/)/,
  board: /^\/leaderboard/,
  you: /^\/(you|u\/|people|settings)/,
};

interface TabProps {
  href: string;
  path: string;
  inside: RegExp;
  label: string;
  icon: (isCurrent: boolean) => ReactNode;
  children?: ReactNode;
}

function Tab({ href, path, inside, label, icon, children }: TabProps) {
  const isCurrent = inside.test(path);
  return (
    <li>
      <Link href={href} className={styles.tab} aria-current={path === href ? "page" : isCurrent ? "true" : undefined}>
        <span className={styles.icon}>{icon(isCurrent)}</span>
        <span className={styles.label}>{label}</span>
        {children}
      </Link>
    </li>
  );
}

/** Along the bottom of a phone, down the side of anything wider. */
export function Tabs() {
  const path = usePathname();
  const { state } = useRepo();
  const snapshot = state.status === "ready" ? state.snapshot : null;
  const waiting = snapshot?.requests.length ?? 0;

  return (
    <nav className={styles.tabs} aria-label="Main" data-composing={path.startsWith("/coffee/")}>
      <Link href="/" className={styles.wordmark} tabIndex={-1} aria-hidden="true">
        <Wordmark />
      </Link>
      <ul>
        <Tab path={path} href="/" inside={INSIDE.feed} label="Feed" icon={(on) => <FeedIcon filled={on} />} />
        <Tab path={path} href="/map" inside={INSIDE.map} label="Map" icon={(on) => <MapIcon filled={on} />} />
        <li className={styles.middle}>
          <Link href="/add" className={styles.log}>
            <span className={styles.cup}>
              <PlusIcon />
            </span>
            <span className={styles.label}>
              Log<span className="visually-hidden"> a coffee</span>
            </span>
          </Link>
        </li>
        <Tab
          path={path}
          href="/leaderboard"
          inside={INSIDE.board}
          label="Leaderboard"
          icon={(on) => <BoardIcon filled={on} />}
        />
        <Tab
          path={path}
          href="/you"
          inside={INSIDE.you}
          label="You"
          icon={() => <PersonCup person={snapshot?.me ?? null} snapshot={snapshot} className={styles.me} />}
        >
          {waiting > 0 ? (
            <span className={styles.waiting}>
              <span aria-hidden="true">{waiting}</span>
              <span className="visually-hidden">, {count(waiting, "request")} to follow you</span>
            </span>
          ) : null}
        </Tab>
      </ul>
      <div className={styles.demo}>
        <DemoLabel />
      </div>
    </nav>
  );
}
