"use client";

import { useState } from "react";
import { FLAVOURS, type FlavourId } from "@/lib/flavours";
import { MAX_FLAVOURS } from "@/lib/types";
import { evenly } from "../cup/crema";
import { Cup, type Level, type Rim } from "../cup/cup";
import { Field } from "./field";
import styles from "./flavour-field.module.css";

const LEVELS: readonly Level[] = [0, 1, 2, 3, 4];
const HALF = FLAVOURS.length / 2;

interface FlavourFieldProps {
  chosen: readonly FlavourId[];
  rim: Rim;
  problem: string | null;
  onChange: (chosen: FlavourId[]) => void;
}

/**
 * A plain two-column grid with the cup standing in the middle, so it fills in front of the thumb that is filling it.
 * Both columns read the same way, swatch then name, which makes twelve names quicker to run down.
 */
export function FlavourField({ chosen, rim, problem, onChange }: FlavourFieldProps) {
  const [refused, setRefused] = useState(false);

  function toggle(id: FlavourId) {
    if (chosen.includes(id)) {
      setRefused(false);
      onChange(chosen.filter((other) => other !== id));
    } else if (chosen.length === MAX_FLAVOURS) {
      setRefused(true);
    } else {
      onChange([...chosen, id]);
    }
  }

  const column = (from: number, to: number) => (
    <ul>
      {FLAVOURS.slice(from, to).map(({ id, label, colour }) => (
        <li key={id}>
          <button type="button" aria-pressed={chosen.includes(id)} onClick={() => toggle(id)}>
            <svg viewBox="0 0 18 18" className={styles.swatch} aria-hidden="true">
              <circle cx="9" cy="9" r="9" fill={colour} />
            </svg>
            <span>{label}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <Field
      id="flavours"
      label="Flavours"
      hint={refused ? "Four is the most. Remove one to swap." : "Up to four"}
      problem={problem}
      live
    >
      <div className={styles.around}>
        {column(0, HALF)}
        <div className={styles.cup}>
          <Cup flavours={evenly(chosen)} rim={rim} detail="large" level={LEVELS[chosen.length]} />
        </div>
        {column(HALF, FLAVOURS.length)}
      </div>
    </Field>
  );
}
