"use client";

import { useRef, useState } from "react";
import { characters } from "@/lib/draft";
import { MAX_NOTE } from "@/lib/types";
import button from "../ui/button.module.css";
import styles from "./note-field.module.css";

const COUNT_FROM = 40;

/** Folded away until it is wanted, so the keyboard never opens by surprise. */
export function NoteField({ note, onChange }: { note: string; onChange: (note: string) => void }) {
  const [isOpen, setIsOpen] = useState(note !== "");
  const focusNext = useRef(false);
  const left = MAX_NOTE - characters(note);

  if (!isOpen) {
    return (
      <button
        type="button"
        className={`${button.quiet} ${styles.add}`}
        onClick={() => {
          focusNext.current = true;
          setIsOpen(true);
        }}
      >
        Add a note
      </button>
    );
  }
  return (
    <div className={styles.note}>
      <label htmlFor="note">Note</label>
      <textarea
        id="note"
        ref={(element) => {
          if (element && focusNext.current) element.focus();
          focusNext.current = false;
        }}
        rows={3}
        name="note"
        autoComplete="off"
        value={note}
        onChange={(event) => onChange([...event.target.value].slice(0, MAX_NOTE).join(""))}
      />
      <p role="status">{left <= COUNT_FROM ? `${left} characters left` : null}</p>
    </div>
  );
}
