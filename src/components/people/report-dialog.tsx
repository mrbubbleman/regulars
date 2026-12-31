"use client";

import { useState } from "react";
import { toRepoError, useRepo } from "@/lib/repo";
import type { Report } from "@/lib/types";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import styles from "./dialogs.module.css";

const REASONS: readonly { value: Report["reason"]; label: string }[] = [
  { value: "spam", label: "It is spam" },
  { value: "unkind", label: "It is unkind" },
  { value: "private-information", label: "It gives away private information" },
  { value: "something-else", label: "Something else" },
];

type Progress = { status: "idle" | "sending" } | { status: "failed"; message: string };

interface ReportDialogProps {
  /** "Gwen Morris", "this comment" */
  what: string;
  target: Report["target"];
  onClose: () => void;
}

export function ReportDialog({ what, target, onClose }: ReportDialogProps) {
  const { state, setNotice } = useRepo();
  const [reason, setReason] = useState<Report["reason"] | null>(null);
  const [progress, setProgress] = useState<Progress>({ status: "idle" });

  async function send() {
    if (state.status !== "ready" || progress.status === "sending") return;
    if (!reason) {
      setProgress({ status: "failed", message: "Choose a reason first." });
      return;
    }
    setProgress({ status: "sending" });
    try {
      await state.repo.report({ target, reason });
      onClose();
      setNotice({ kind: "done", text: "Report sent" });
    } catch (error) {
      setProgress({ status: "failed", message: `Your report was not sent. ${toRepoError(error).message}` });
    }
  }

  return (
    <Dialog title={`Report ${what}`} size="note" onClose={onClose}>
      <div className={styles.body}>
        <p>They will not be told who reported them.</p>
        <fieldset className={styles.reasons}>
          <legend className="visually-hidden">What is wrong?</legend>
          {REASONS.map(({ value, label }) => (
            <label key={value}>
              <input
                type="radio"
                name="reason"
                checked={reason === value}
                onChange={() => {
                  setReason(value);
                  setProgress({ status: "idle" });
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {progress.status === "failed" ? <Message text={progress.message} /> : null}
        <button
          type="button"
          className={button.secondary}
          aria-disabled={progress.status === "sending"}
          onClick={() => void send()}
        >
          {progress.status === "sending" ? "Sending report" : "Send report"}
        </button>
      </div>
    </Dialog>
  );
}
