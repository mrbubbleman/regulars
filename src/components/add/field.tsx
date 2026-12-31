import type { ReactNode } from "react";
import type { Missing } from "@/lib/draft";
import { AlertIcon } from "../icons";
import styles from "./field.module.css";

interface FieldProps {
  id: Missing;
  label: string;
  hint?: string;
  /** Said in place of the hint when saving was tried without this. */
  problem: string | null;
  /** The hint changes in answer to a tap, so it should be read out. */
  live?: boolean;
  children: ReactNode;
}

const fieldId = (id: Missing) => `field-${id}`;

/** Clear of the bar by about a finger. */
const CLEAR = 12;

/** Puts focus on a field and all of it in view, above the bar at the bottom however tall that is just now. */
export function bringToField(id: Missing, bar: HTMLElement | null) {
  const field = document.getElementById(fieldId(id));
  if (!field) return;
  field.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
  const { top, bottom } = field.getBoundingClientRect();
  const floor = bar?.getBoundingClientRect().top ?? window.innerHeight;
  if (top < 0) window.scrollBy(0, top - CLEAR);
  else if (bottom > floor - CLEAR) window.scrollBy(0, Math.min(top, bottom - floor + CLEAR));
}

export function Field({ id, label, hint, problem, live = false, children }: FieldProps) {
  const hintId = `${fieldId(id)}-hint`;
  return (
    <fieldset id={fieldId(id)} className={styles.field} aria-describedby={hintId}>
      <legend className="visually-hidden">{label}</legend>
      <div className={styles.head}>
        <span className={styles.label} aria-hidden="true">
          {label}
        </span>
        <p id={hintId} className={problem ? styles.problem : styles.hint} role={live ? "status" : undefined}>
          {problem ? <AlertIcon /> : null}
          {problem ?? hint}
        </p>
      </div>
      {children}
    </fieldset>
  );
}
