"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BackIcon } from "../icons";
import styles from "./back-link.module.css";

/** How long the history was when the app opened. Pages of ours add to it, and a replaced page does not. */
let lengthAtStart: number | null = null;

/** Whether the page before this one is ours, so that going back stays inside the app. */
function canGoBack(): boolean {
  // TypeScript has no types for this one yet.
  const navigation: unknown = "navigation" in window ? window.navigation : undefined;
  if (typeof navigation === "object" && navigation !== null && "canGoBack" in navigation) {
    return navigation.canGoBack === true;
  }
  // Older browsers cannot say, so they go by whether the history has grown.
  return lengthAtStart !== null && window.history.length > lengthAtStart;
}

/** In the root layout, once. */
export function RememberMoves() {
  useEffect(() => {
    lengthAtStart ??= window.history.length;
  }, []);
  return null;
}

/** Goes back to wherever you came from, with its scroll position. From a shared link it goes to the fallback. */
export function BackLink({ fallback }: { fallback: string }) {
  const router = useRouter();
  return (
    <Link
      href={fallback}
      className={styles.back}
      onClick={(event) => {
        if (!canGoBack() || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        router.back();
      }}
    >
      <BackIcon />
      Back
    </Link>
  );
}
