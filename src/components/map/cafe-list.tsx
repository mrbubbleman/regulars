"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { WantButton } from "../coffee/want-button";
import { Cup } from "../cup/cup";
import { VerdictMark } from "../icons";
import button from "../ui/button.module.css";
import { Score } from "../ui/score";
import { cafeHref, logHref } from "../view";
import { VERDICT_WORDS } from "../words";
import type { CafeView, List } from "./cafe-view";
import styles from "./cafe-list.module.css";

const EMPTY: Record<List, string> = {
  everyone: "No coffees yet. Log your first one and its cup will appear on the map.",
  been: "You have not logged a coffee yet. Cafés join this list when you do, best first.",
  want: "Nothing here yet. Press “Want to try” on any café and it will wait for you here.",
  "for-you":
    "Nothing to suggest yet. Cafés appear here when someone you follow would go back to one you have not tried.",
};

interface CafeListProps {
  cafes: readonly CafeView[];
  list: List;
  isFiltered: boolean;
  selected: string | null;
  wanted: ReadonlySet<string>;
  onSelect: (key: string | null) => void;
  onEveryone: () => void;
  onClear: () => void;
}

export function CafeList(props: CafeListProps) {
  const { cafes, list, isFiltered, selected, wanted, onSelect, onEveryone, onClear } = props;
  if (cafes.length === 0) {
    return (
      <div className={styles.empty}>
        <p>{isFiltered ? "No café here matches your filters." : EMPTY[list]}</p>
        {isFiltered ? (
          <button type="button" className={button.secondary} onClick={onClear}>
            Clear filters
          </button>
        ) : list === "everyone" ? null : (
          <button type="button" className={button.secondary} onClick={onEveryone}>
            Show everyone’s cafés
          </button>
        )}
      </div>
    );
  }
  return (
    <ul className={styles.list}>
      {cafes.map((cafe, index) => (
        <CafeRow
          key={cafe.key}
          cafe={cafe}
          heading={list === "been" && cafes[index - 1]?.rim !== cafe.rim}
          open={cafe.key === selected}
          wanted={wanted.has(cafe.key)}
          onToggle={() => onSelect(cafe.key === selected ? null : cafe.key)}
        />
      ))}
    </ul>
  );
}

interface CafeRowProps {
  cafe: CafeView;
  /** Whether a new verdict starts here. */
  heading: boolean;
  open: boolean;
  wanted: boolean;
  onToggle: () => void;
}

function CafeRow({ cafe, heading, open, wanted, onToggle }: CafeRowProps) {
  const row = useRef<HTMLLIElement>(null);

  // Focus stays where it was: on the pin when the pin was tapped.
  useEffect(() => {
    const item = row.current;
    const list = item?.parentElement;
    if (!open || !item || !list) return;
    // Moves the list alone. scrollIntoView would also scroll the clipped boxes around it.
    const above = item.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientTop;
    const below = above + item.offsetHeight - list.clientHeight;
    if (above < 0) list.scrollTop += above;
    // A row too tall for the panel shows its top, where the name is.
    else if (below > 0) list.scrollTop += Math.min(above, below);
  }, [open]);

  return (
    <li ref={row} className={styles.row} data-open={open}>
      {heading && cafe.rim !== "none" ? (
        <p className={styles.heading}>
          <VerdictMark verdict={cafe.rim} />
          {VERDICT_WORDS[cafe.rim]}
        </p>
      ) : null}
      <button type="button" className={styles.summary} aria-expanded={open} onClick={onToggle}>
        {cafe.place === null ? null : (
          <span className={styles.place}>
            <span className="visually-hidden">Number </span>
            {cafe.place}
          </span>
        )}
        <Cup flavours={cafe.flavours} rim={cafe.rim} detail="small" className={styles.cup} />
        <span className={styles.text}>
          <span className={styles.name}>{cafe.name}</span>
          {cafe.address ? <span className={styles.soft}>{cafe.address}</span> : null}
          {cafe.place === null
            ? cafe.verdicts.map(({ verdict, words }) => (
                <span key={verdict} className={styles.verdict}>
                  <VerdictMark verdict={verdict} />
                  <span>{words}</span>
                </span>
              ))
            : null}
          {cafe.reason ? <span className={styles.soft}>{cafe.reason}</span> : null}
          {cafe.verdicts.length === 0 ? <span className={styles.soft}>No coffees here yet</span> : null}
        </span>
        {cafe.score ? (
          <span className={styles.score}>
            <Score value={cafe.score.value} />
            {cafe.place === null ? <span>{cafe.score.of}</span> : null}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className={styles.details}>
          <Link href={cafeHref(cafe.key)} className={button.secondary}>
            Open<span className="visually-hidden"> {cafe.name}</span>
          </Link>
          <Link href={logHref(cafe.key)} className={button.secondary}>
            Log here
          </Link>
          {cafe.hasBeen ? null : <WantButton cafe={cafe.cafe} wanted={wanted} />}
        </div>
      ) : null}
    </li>
  );
}
