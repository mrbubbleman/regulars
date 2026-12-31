"use client";

import type { ReactNode } from "react";
import { useRepo } from "@/lib/repo";
import type { Repo, Snapshot } from "@/lib/types";
import button from "./button.module.css";
import styles from "./gate.module.css";
import { Message } from "./message";

interface GateProps {
  /** The shape of the page while its data is on the way. */
  loading: ReactNode;
  children: (snapshot: Snapshot, repo: Repo) => ReactNode;
}

/** Everything that can stand between a page and its data. */
export function Gate({ loading, children }: GateProps) {
  const { state } = useRepo();
  switch (state.status) {
    case "loading":
      return loading;
    // AccountGate asks who they are, so this only shows for a moment.
    case "signed-out":
    case "no-profile":
      return loading;
    case "failed":
      return (
        <div className={styles.failed}>
          <Message text={state.error.message}>
            <button type="button" className={button.quiet} onClick={state.retry}>
              Try again
            </button>
          </Message>
        </div>
      );
    case "ready":
      return children(state.snapshot, state.repo);
  }
}
