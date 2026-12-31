"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Snapshot } from "@/lib/types";
import { KnownCoffee } from "../coffee/coffee-entry";
import { SearchIcon } from "../icons";
import { InviteButton } from "../people/invite-button";
import { DemoLabel } from "../shell/demo-label";
import { Wordmark } from "../shell/wordmark";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { LoadingRows } from "../ui/loading-rows";
import styles from "./feed-screen.module.css";
import { ForYou } from "./for-you";

/** Two or three screens on a phone. */
const PAGE = 15;
/** Kept while the app is open, so Back returns to the same place in a long feed. */
let opened = PAGE;

export function FeedScreen() {
  return (
    <main id="content" className={styles.page}>
      <header className={styles.header}>
        <h1>
          <span className={styles.wordmark}>
            <Wordmark />
          </span>
          <span className={styles.title}>Feed</span>
        </h1>
        <div className={styles.demo}>
          <DemoLabel />
        </div>
        <div className={styles.find}>
          <Link href="/people?find" className={styles.search}>
            <SearchIcon />
            Find people
          </Link>
          <InviteButton label="Invite" />
        </div>
      </header>
      <Gate loading={<LoadingRows label="Getting the latest coffees" />}>
        {(snapshot) => (
          <>
            <Feed snapshot={snapshot} />
            <ForYou snapshot={snapshot} />
          </>
        )}
      </Gate>
    </main>
  );
}

function Feed({ snapshot }: { snapshot: Snapshot }) {
  const { coffees, following } = snapshot;
  const [shown, setShown] = useState(() => opened);
  const end = useRef<HTMLButtonElement>(null);
  const hasMore = coffees.length > shown;

  function showMore() {
    opened = shown + PAGE;
    setShown(opened);
  }

  useEffect(() => {
    if (!end.current) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        opened = shown + PAGE;
        setShown(opened);
      },
      { rootMargin: "800px" },
    );
    watcher.observe(end.current);
    return () => watcher.disconnect();
  }, [shown, hasMore]);

  if (coffees.length === 0) {
    return (
      <div className={styles.empty}>
        <h2>No coffees yet</h2>
        <p>
          {following.length > 0
            ? "Nobody you follow has logged one. Yours can be the first."
            : "Your coffees and those of the people you follow show up here."}
        </p>
        <Link href="/add" className={button.primary}>
          Log a coffee
        </Link>
        <InviteButton label="Invite a friend" />
      </div>
    );
  }
  return (
    <section className={styles.feed} aria-label="Latest coffees">
      <ol>
        {coffees.slice(0, shown).map((coffee) => (
          <li key={coffee.id}>
            <KnownCoffee coffee={coffee} snapshot={snapshot} within="feed" />
          </li>
        ))}
      </ol>
      {hasMore ? (
        <button type="button" ref={end} className={`${button.quiet} ${styles.more}`} onClick={showMore}>
          Show older coffees
        </button>
      ) : (
        <p className={styles.end}>That is every coffee so far.</p>
      )}
    </section>
  );
}
