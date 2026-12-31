"use client";

import { useRepo } from "@/lib/repo";
import type { Cafe } from "@/lib/types";
import { wantChange } from "../changes";
import { PlusIcon, TickIcon } from "../icons";
import styles from "./actions.module.css";

interface WantButtonProps {
  cafe: Cafe;
  wanted: boolean;
  /** "plain" sits in a row of small actions. "boxed" stands beside other buttons. */
  look?: "plain" | "boxed";
}

export function WantButton({ cafe, wanted, look = "plain" }: WantButtonProps) {
  const { act } = useRepo();
  return (
    <button
      type="button"
      className={look === "boxed" ? styles.boxed : styles.want}
      aria-pressed={wanted}
      onClick={() => void act(wantChange(cafe, !wanted))}
    >
      {wanted ? <TickIcon /> : <PlusIcon />}
      Want to try
      <span className="visually-hidden"> {cafe.name}</span>
    </button>
  );
}
