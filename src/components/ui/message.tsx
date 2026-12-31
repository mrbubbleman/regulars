import type { ReactNode } from "react";
import { AlertIcon } from "../icons";
import styles from "./message.module.css";

/** Something went wrong, or needs attention. Children after the text are the ways out. */
export function Message({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className={styles.message} role="alert">
      <AlertIcon />
      <p>{text}</p>
      {children ? <div className={styles.actions}>{children}</div> : null}
    </div>
  );
}
