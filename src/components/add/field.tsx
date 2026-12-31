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
  /** For choices that explain themselves. The label is still read out. */
  quiet?: boolean;
  /** The hint changes in answer to a tap, so it should be read out. */
  live?: boolean;
  children: ReactNode;
}

export const fieldId = (id: Missing) => `field-${id}`;

export function Field({ id, label, hint, problem, quiet = false, live = false, children }: FieldProps) {
  const hintId = `${fieldId(id)}-hint`;
  return (
    <fieldset id={fieldId(id)} className={styles.field} aria-describedby={hintId}>
      <legend className="visually-hidden">{label}</legend>
      <div className={quiet && !problem ? "visually-hidden" : styles.head}>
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
