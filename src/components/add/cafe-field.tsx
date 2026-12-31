"use client";

import { useState } from "react";
import type { Draft } from "@/lib/draft";
import type { Cafe } from "@/lib/types";
import { LocateIcon, SearchIcon } from "../icons";
import button from "../ui/button.module.css";
import { CafeDialog } from "./cafe-dialog";
import { optionKey, type CafeOption } from "./cafe-options";
import styles from "./cafe-field.module.css";
import { Field } from "./field";

const RECENT = 3;

interface CafeFieldProps {
  cafe: Draft["cafe"];
  /** Mine first, latest first. */
  known: readonly Cafe[];
  /** The café whose page led here, when an unfinished draft is for another one. */
  offer: Cafe | null;
  problem: string | null;
  hint: string | undefined;
  onChoose: (cafe: CafeOption) => void;
  onDeclineOffer: () => void;
}

export function CafeField({ cafe, known, offer, problem, hint, onChoose, onDeclineOffer }: CafeFieldProps) {
  const [dialog, setDialog] = useState<"closed" | "search" | "near">("closed");
  const choose = (option: CafeOption) => {
    setDialog("closed");
    onChoose(option);
  };

  return (
    <Field id="cafe" label="Café" hint={hint} problem={problem}>
      {cafe ? (
        <div className={styles.chosen}>
          <p>
            <span className={styles.name}>{cafe.name}</span>
            {cafe.address ? <span className={styles.address}>{cafe.address}</span> : null}
          </p>
          <button type="button" className={button.quiet} onClick={() => setDialog("search")}>
            Change<span className="visually-hidden"> café</span>
          </button>
        </div>
      ) : (
        <div className={styles.tray}>
          <ul>
            {known.slice(0, RECENT).map((option) => (
              <li key={optionKey(option)}>
                <button type="button" onClick={() => choose(option)}>
                  <span className={styles.name}>{option.name}</span>
                  {option.address ? <span className={styles.address}>{option.address}</span> : null}
                </button>
              </li>
            ))}
          </ul>
          <div className={styles.others}>
            <button type="button" onClick={() => setDialog("near")}>
              <LocateIcon />
              Near me
            </button>
            <button type="button" onClick={() => setDialog("search")}>
              <SearchIcon />
              Search
            </button>
          </div>
        </div>
      )}
      {offer && cafe ? (
        <div className={styles.offer}>
          <p>You have an unfinished coffee at {cafe.name}.</p>
          <div>
            <button type="button" className={button.secondary} onClick={() => choose(offer)}>
              Use {offer.name}
            </button>
            <button type="button" className={button.quiet} onClick={onDeclineOffer}>
              Keep {cafe.name}
            </button>
          </div>
        </div>
      ) : null}
      {dialog === "closed" ? null : (
        <CafeDialog start={dialog} known={known} onChoose={choose} onClose={() => setDialog("closed")} />
      )}
    </Field>
  );
}
