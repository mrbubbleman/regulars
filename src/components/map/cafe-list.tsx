"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Cup } from "../cup/cup";
import { VerdictMark } from "../icons";
import button from "../ui/button.module.css";
import { flavourWords, whenWords } from "../words";
import type { CafeView, CoffeeView, Filter } from "./cafe-view";
import styles from "./cafe-list.module.css";

const LATEST = 3;

const EMPTY: Record<Filter, string> = {
  everyone: "No coffees yet. Log your first one and its cup will appear on the map.",
  me: "You have not logged a coffee yet.",
  new: "Nothing to suggest at the moment. Cafés appear here when a friend would go back to one you have not tried.",
};

interface CafeListProps {
  cafes: readonly CafeView[];
  filter: Filter;
  selected: string | null;
  onSelect: (key: string | null) => void;
  onEveryone: () => void;
}

export function CafeList({ cafes, filter, selected, onSelect, onEveryone }: CafeListProps) {
  if (cafes.length === 0) {
    return (
      <div className={styles.empty}>
        <Cup flavours={[]} rim="undecided" detail="large" className={styles.emptyCup} />
        <p>{EMPTY[filter]}</p>
        {filter === "everyone" ? null : (
          <button type="button" className={button.secondary} onClick={onEveryone}>
            Show everyone
          </button>
        )}
      </div>
    );
  }
  return (
    <ul className={styles.list}>
      {cafes.map((cafe) => (
        <CafeRow
          key={cafe.key}
          cafe={cafe}
          open={cafe.key === selected}
          onToggle={() => onSelect(cafe.key === selected ? null : cafe.key)}
        />
      ))}
    </ul>
  );
}

function CafeRow({ cafe, open, onToggle }: { cafe: CafeView; open: boolean; onToggle: () => void }) {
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
      <button type="button" className={styles.summary} aria-expanded={open} onClick={onToggle}>
        <Cup flavours={cafe.flavours} rim={cafe.rim} detail="small" className={styles.cup} />
        <span className={styles.text}>
          <span className={styles.name}>{cafe.name}</span>
          {cafe.goBack ? (
            <span className={styles.verdict}>
              <VerdictMark goBack />
              <span>{cafe.goBack}</span>
            </span>
          ) : null}
          {cafe.reason ? <span className={styles.reason}>{cafe.reason}</span> : null}
          {cafe.once ? (
            <span className={styles.verdict}>
              <VerdictMark goBack={false} />
              <span>{cafe.once}</span>
            </span>
          ) : null}
          {cafe.coffees.length === 0 ? <span className={styles.reason}>No coffees here yet</span> : null}
        </span>
      </button>
      {open ? (
        <div className={styles.details}>
          {cafe.address ? <p className={styles.address}>{cafe.address}</p> : null}
          {cafe.regulars ? <p className={styles.address}>{cafe.regulars}</p> : null}
          <Link href={`/add?cafe=${encodeURIComponent(cafe.key)}`} className={button.secondary}>
            Log a coffee here
          </Link>
          {cafe.coffees.length > 0 ? (
            <ul className={styles.coffees}>
              {cafe.coffees.slice(0, LATEST).map((view) => (
                <CoffeeLine key={view.coffee.id} {...view} />
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function CoffeeLine({ coffee, who }: CoffeeView) {
  return (
    <li className={styles.coffee}>
      <VerdictMark goBack={coffee.goBack} />
      <div>
        <p className={styles.who}>
          <strong>{who}</strong>, {whenWords(coffee.hadAt, new Date())}
          <span className="visually-hidden">. {coffee.goBack ? "Would go back." : "Once was enough."}</span>
        </p>
        <p className={styles.what}>
          {coffee.drink}, {flavourWords(coffee.flavours)}
        </p>
        {coffee.note ? <p>{coffee.note}</p> : null}
        {coffee.photoUrl ? (
          // Already sized on the device, and often a data: URL, so there is nothing for next/image to do.
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.photo} src={coffee.photoUrl} alt={`${who}: ${coffee.drink}`} loading="lazy" />
        ) : null}
      </div>
    </li>
  );
}

/** Empty cups waiting to be filled. */
export function LoadingList() {
  return (
    <div role="status">
      <span className="visually-hidden">Getting your coffees</span>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className={styles.placeholder}>
          <Cup flavours={[]} rim="undecided" detail="small" className={styles.cup} />
          <span />
        </div>
      ))}
    </div>
  );
}
