import Link from "next/link";
import { suggestions } from "@/lib/taste";
import type { Snapshot } from "@/lib/types";
import { Cup } from "../cup/cup";
import { Score } from "../ui/score";
import { cafeHref, viewOf } from "../view";
import { suggestionWords } from "../map/cafe-view";
import styles from "./for-you.module.css";

const MOST = 3;

/** Beside the feed where there is room for it. On a phone the same list is one tap away on the map. */
export function ForYou({ snapshot }: { snapshot: Snapshot }) {
  const best = suggestions(snapshot).slice(0, MOST);
  if (best.length === 0) return null;
  const view = viewOf(snapshot);
  return (
    <aside className={styles.aside} aria-labelledby="for-you">
      <h2 id="for-you">For you</h2>
      <ul>
        {best.map((suggestion) => {
          const { group, predicted } = suggestion;
          const words = suggestionWords(suggestion, view);
          return (
            <li key={group.key}>
              <Cup flavours={words.flavours} rim="none" detail="small" className={styles.cup} />
              <div>
                <Link href={cafeHref(group.key)}>{group.cafe.name}</Link>
                <p>{words.who}</p>
              </div>
              {predicted ? <Score value={predicted.score} label="Predicted score" /> : null}
            </li>
          );
        })}
      </ul>
      <Link href="/map?show=for-you">See all on the map</Link>
    </aside>
  );
}
