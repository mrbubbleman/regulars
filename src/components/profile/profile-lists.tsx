"use client";

import { useRef, useState, type ReactNode } from "react";
import type { Cafe, Coffee, Profile, Ranking, Snapshot } from "@/lib/types";
import { cafeKey, tasteProfile } from "@/lib/taste";
import { scoresFor } from "@/lib/ranking";
import { CoffeeEntry, KnownCoffee } from "../coffee/coffee-entry";
import { WantButton } from "../coffee/want-button";
import { focusNext } from "../people/focus-next";
import button from "../ui/button.module.css";
import { cafeHref, rankedCafes, viewOf } from "../view";
import { firstName, moreForScores, verdictWords } from "../words";
import styles from "./profile.module.css";
import { RankedList, type RankedRow } from "./ranked-list";

const RANKED_FIRST = 5;
const COFFEES_FIRST = 5;
const MORE_COFFEES = 20;

interface ProfileListsProps {
  person: Profile;
  cafes: readonly Cafe[];
  /** Newest first, and only this person's. */
  coffees: readonly Coffee[];
  rankings: readonly Ranking[];
  /** Mine, to know which cafés are on my map. */
  snapshot: Snapshot;
}

export function ProfileLists({ person, cafes, coffees, rankings, snapshot }: ProfileListsProps) {
  const view = viewOf(snapshot);
  const isMe = person.id === snapshot.me.id;
  const [allRanked, setAllRanked] = useState(false);
  const [shown, setShown] = useState(COFFEES_FIRST);
  const ranking = useRef<HTMLElement>(null);
  const recent = useRef<HTMLElement>(null);

  const keyOf = new Map(cafes.map((cafe) => [cafe.id, cafeKey(cafe)]));
  const byId = new Map(cafes.map((cafe) => [cafe.id, cafe]));
  const scores = scoresFor(rankings, person.id);
  const ranked = rankedCafes(rankings, person.id, keyOf);
  const locked = moreForScores(ranked.length, isMe ? { isMe } : { isMe, name: firstName(person) });

  const wantFor = (cafe: Cafe): ReactNode => {
    const key = cafeKey(cafe);
    return isMe || view.myPlaces.has(key) ? null : <WantButton cafe={cafe} wanted={view.wanted.has(key)} />;
  };
  const rows = ranked.slice(0, allRanked ? undefined : RANKED_FIRST).flatMap((entry): RankedRow[] => {
    const cafe = byId.get(entry.cafeId);
    if (!cafe) return [];
    const here = coffees.filter((coffee) => keyOf.get(coffee.cafeId) === entry.key);
    return [
      {
        ...entry,
        // My own name for a café I know, so that it reads the same everywhere.
        name: view.byKey.get(entry.key)?.cafe.name ?? cafe.name,
        address: cafe.address,
        flavours: tasteProfile(here),
        score: scores?.get(entry.cafeId) ?? null,
        href: view.byKey.has(entry.key) ? cafeHref(entry.key) : null,
        action: wantFor(cafe),
      },
    ];
  });

  const showAllRanked = () => {
    setAllRanked(true);
    focusNext(() => ranking.current?.querySelectorAll("li")[RANKED_FIRST]);
  };
  const showOlder = () => {
    setShown(shown + MORE_COFFEES);
    focusNext(() => recent.current?.querySelectorAll("li")[shown]);
  };

  const known = new Set(snapshot.coffees.map(({ id }) => id));
  return (
    <div className={styles.lists}>
      <section ref={ranking} aria-labelledby="ranked">
        <h2 id="ranked">{isMe ? "Your list" : `${firstName(person)}’s list`}</h2>
        {locked ? <p className={styles.soft}>{locked}</p> : null}
        <RankedList rows={rows} words={(verdict) => verdictWords(verdict, isMe)} />
        {ranked.length > RANKED_FIRST && !allRanked ? (
          <button type="button" className={`${button.quiet} ${styles.more}`} onClick={showAllRanked}>
            Show all {ranked.length} cafés
          </button>
        ) : null}
      </section>
      <section ref={recent} aria-labelledby="recent">
        <h2 id="recent">Recent coffees</h2>
        <ol className={styles.coffees}>
          {coffees.slice(0, shown).map((coffee) => {
            const cafe = byId.get(coffee.cafeId);
            if (!cafe) return null;
            return (
              <li key={coffee.id}>
                {known.has(coffee.id) ? (
                  <KnownCoffee coffee={coffee} snapshot={snapshot} within="person" />
                ) : (
                  <CoffeeEntry
                    coffee={coffee}
                    cafe={cafe}
                    person={person}
                    isMine={false}
                    score={null}
                    within="person"
                    cafeLink={view.byKey.has(cafeKey(cafe)) ? cafeHref(cafeKey(cafe)) : null}
                  />
                )}
              </li>
            );
          })}
        </ol>
        {coffees.length > shown ? (
          <button type="button" className={`${button.quiet} ${styles.more}`} onClick={showOlder}>
            Show older coffees
          </button>
        ) : null}
      </section>
    </div>
  );
}
