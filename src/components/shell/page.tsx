import type { ReactNode } from "react";
import { BackLink } from "./back-link";
import styles from "./page.module.css";

interface PageProps {
  title: ReactNode;
  /** Where Back goes when there is nothing to go back to. Left out on the tabs themselves. */
  back?: string;
  /** Beside the title. */
  action?: ReactNode;
  /** Room for two columns on a wide screen. */
  wide?: boolean;
  children: ReactNode;
}

export function Page({ title, back, action, wide = false, children }: PageProps) {
  return (
    <main id="content" className={styles.page} data-wide={wide}>
      {back === undefined ? null : <BackLink fallback={back} />}
      <header className={styles.header}>
        <h1>{title}</h1>
        {action}
      </header>
      {children}
    </main>
  );
}
