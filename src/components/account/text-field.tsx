import type { ComponentPropsWithRef, ReactNode } from "react";
import { AlertIcon } from "../icons";
import styles from "./account.module.css";

interface TextFieldProps extends Omit<ComponentPropsWithRef<"input">, "id" | "aria-invalid" | "aria-describedby"> {
  id: string;
  label: string;
  hint?: ReactNode;
  /** Said in place of the hint. */
  problem: string | null;
  /** The hint changes with typing, so it should be read out. */
  live?: boolean;
}

export function TextField({ id, label, hint, problem, live = false, ...input }: TextFieldProps) {
  const hintId = `${id}-hint`;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input {...input} id={id} aria-invalid={problem !== null} aria-describedby={hintId} />
      <p id={hintId} className={problem ? styles.problem : styles.hint} role={live || problem ? "status" : undefined}>
        {problem ? <AlertIcon /> : null}
        {problem ?? hint}
      </p>
    </div>
  );
}
