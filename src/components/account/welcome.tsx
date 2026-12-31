import type { ReactNode } from "react";
import styles from "./account.module.css";

interface WelcomeProps {
  /** Above the task, or beside it on a wide screen. Left out where the wordmark brings its own. */
  cup?: ReactNode;
  children: ReactNode;
}

/** A page with one thing to do. */
export function Welcome({ cup, children }: WelcomeProps) {
  return (
    <main id="content" className={styles.welcome}>
      {cup ? (
        <div className={styles.cups} aria-hidden="true">
          {cup}
        </div>
      ) : null}
      <div className={styles.task}>{children}</div>
    </main>
  );
}
