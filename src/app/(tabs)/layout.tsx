import type { ReactNode } from "react";
import { Tabs } from "@/components/shell/tabs";
import styles from "./layout.module.css";

/** Every page but the ones with a single job to finish: logging, comparing and editing. */
export default function TabsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#content" className={styles.skip}>
        Skip to content
      </a>
      <Tabs />
      <div className={styles.page}>{children}</div>
    </>
  );
}
