"use client";

import { useState } from "react";
import { DraftStore } from "@/lib/draft";
import { toRepoError, useRepo } from "@/lib/repo";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import styles from "./demo-label.module.css";

type ResetState = { step: "closed" } | { step: "asking" } | { step: "failed"; message: string };

/** Says that this is sample data, and offers to put it back. */
export function DemoLabel() {
  const { demo, state, refresh } = useRepo();
  const [reset, setReset] = useState<ResetState>({ step: "closed" });
  if (!demo) return null;

  async function confirm(repo: NonNullable<typeof demo>) {
    try {
      await repo.reset();
      if (state.status === "ready") await new DraftStore(state.snapshot.me.id).clear();
      await refresh();
      setReset({ step: "closed" });
    } catch (error) {
      setReset({ step: "failed", message: toRepoError(error).message });
    }
  }

  return (
    <>
      <button type="button" className={styles.label} onClick={() => setReset({ step: "asking" })}>
        Demo data
      </button>
      {reset.step === "closed" ? null : (
        <Dialog title="This is sample data" size="note" onClose={() => setReset({ step: "closed" })}>
          <div className={styles.body}>
            <p>
              The people and cafés are made up. What you do here stays in this browser and nobody else sees it.
              Resetting puts the sample data back and removes anything you have added.
            </p>
            {reset.step === "failed" ? <Message text={reset.message} /> : null}
            <div className={styles.actions}>
              <button type="button" className={button.secondary} onClick={() => void confirm(demo)}>
                Reset the demo
              </button>
              <button type="button" className={button.quiet} onClick={() => setReset({ step: "closed" })}>
                Leave it as it is
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
