"use client";

import { useState } from "react";
import { VERDICTS } from "@/lib/types";
import { evenly } from "../cup/crema";
import { Cup } from "../cup/cup";
import { Dialog } from "../ui/dialog";
import { VERDICT_WORDS } from "../words";
import styles from "./cup-key.module.css";

/** Beside the map, where the rims have no words of their own. */
export function CupKey() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.open} onClick={() => setOpen(true)}>
        Cup key
      </button>
      {open ? (
        <Dialog title="What the cups mean" size="note" onClose={() => setOpen(false)}>
          <div className={styles.key}>
            <p>The rim is the verdict: yours on a café, and the drinker’s on a coffee.</p>
            <ul>
              {VERDICTS.map((verdict) => (
                <li key={verdict}>
                  <Cup flavours={evenly(["chocolate", "nutty"])} rim={verdict} detail="large" />
                  {VERDICT_WORDS[verdict]}
                </li>
              ))}
              <li>
                <Cup flavours={evenly(["chocolate", "nutty"])} rim="none" detail="large" />
                You have not been
              </li>
            </ul>
            <p>The coffee inside is a blend of the flavours people found there.</p>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
