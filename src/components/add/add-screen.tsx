"use client";

import { useRepo } from "@/lib/repo";
import button from "../ui/button.module.css";
import { Message } from "../ui/message";
import { LogForm } from "./log-form";
import styles from "./add-screen.module.css";

export function AddScreen({ requestedCafe }: { requestedCafe: string | null }) {
  const { state, refresh } = useRepo();
  switch (state.status) {
    case "loading":
      return (
        <div className={styles.loading} role="status">
          <span className="visually-hidden">Getting your cafés</span>
          <span />
          <span />
          <span />
        </div>
      );
    case "live-pending":
      return <p>Signing in is not available yet. Run Regulars without the Supabase keys to use the demo.</p>;
    case "no-profile":
      return <p>There is no one here any more. Go back to the map and reset the demo to start again.</p>;
    case "failed":
      return (
        <Message text={state.error.message}>
          <button type="button" className={button.quiet} onClick={state.retry}>
            Try again
          </button>
        </Message>
      );
    case "ready":
      return <LogForm repo={state.repo} snapshot={state.snapshot} requestedCafe={requestedCafe} refresh={refresh} />;
  }
}
