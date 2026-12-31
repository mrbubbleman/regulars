"use client";

import { useState, type ReactNode } from "react";
import { toRepoError } from "@/lib/repo";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import styles from "./account.module.css";

interface ConfirmDialogProps {
  title: string;
  /** What will change. */
  children: ReactNode;
  confirm: string;
  confirming: string;
  cancel: string;
  /** Closes the dialog itself when it is done. A rejection is shown here. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export function ConfirmDialog({
  title,
  children,
  confirm,
  confirming,
  cancel,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [state, setState] = useState<{ status: "idle" | "busy" } | { status: "failed"; message: string }>({
    status: "idle",
  });

  async function submit() {
    if (state.status === "busy") return;
    setState({ status: "busy" });
    try {
      await onConfirm();
    } catch (error) {
      setState({ status: "failed", message: toRepoError(error).message });
    }
  }

  return (
    <Dialog title={title} size="note" onClose={onClose}>
      <div className={styles.body}>
        {children}
        {state.status === "failed" ? <Message text={state.message} /> : null}
        <button
          type="button"
          className={button.secondary}
          aria-disabled={state.status === "busy"}
          onClick={() => void submit()}
        >
          {state.status === "busy" ? confirming : confirm}
        </button>
        <button type="button" className={button.quiet} onClick={onClose}>
          {cancel}
        </button>
      </div>
    </Dialog>
  );
}
