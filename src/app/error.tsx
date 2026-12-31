"use client";

import button from "@/components/ui/button.module.css";
import styles from "./lost.module.css";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className={styles.lost}>
      <h1>This page stopped working</h1>
      <p>A coffee you were logging is still here. Try again, or reload the page.</p>
      <button type="button" className={button.primary} onClick={retry}>
        Try again
      </button>
    </main>
  );
}
