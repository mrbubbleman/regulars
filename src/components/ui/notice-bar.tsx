"use client";

import { useEffect } from "react";
import { useRepo } from "@/lib/repo";
import { AlertIcon, CloseIcon, TickIcon } from "../icons";
import styles from "./notice-bar.module.css";

const DONE_MS = 6000;

/** Good news leaves by itself. Bad news stays until it is dismissed or something else is tried. */
export function NoticeBar() {
  const { notice, setNotice } = useRepo();

  useEffect(() => {
    if (notice?.kind !== "done") return;
    const timer = setTimeout(() => setNotice(null), DONE_MS);
    return () => clearTimeout(timer);
  }, [notice, setNotice]);

  return (
    <div className={styles.place} role="status">
      {notice ? (
        <div className={styles.notice} data-kind={notice.kind}>
          {notice.kind === "done" ? <TickIcon /> : <AlertIcon />}
          <p>{notice.text}</p>
          <button type="button" onClick={() => setNotice(null)}>
            <CloseIcon />
            <span className="visually-hidden">Dismiss</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
