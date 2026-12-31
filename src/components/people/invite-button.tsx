"use client";

import { useEffect, useState } from "react";
import { toRepoError, useRepo } from "@/lib/repo";
import { INVITE_DAYS } from "@/lib/types";
import { PeopleIcon, TickIcon } from "../icons";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import styles from "./dialogs.module.css";

type Invite =
  | { status: "making" }
  | { status: "ready"; link: string; copied: boolean; trouble: string | null }
  | { status: "failed"; message: string };

export function InviteButton({ label }: { label: string }) {
  const { state } = useRepo();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={button.secondary}
        aria-disabled={state.status !== "ready"}
        onClick={() => {
          if (state.status === "ready") setOpen(true);
        }}
      >
        <PeopleIcon />
        {label}
      </button>
      {open ? <InviteDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function InviteDialog({ onClose }: { onClose: () => void }) {
  const { state } = useRepo();
  const repo = state.status === "ready" ? state.repo : null;
  const [invite, setInvite] = useState<Invite>({ status: "making" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!repo) return;
    let current = true;
    repo.createInvite().then(
      (code) => {
        if (!current) return;
        const link = `${window.location.origin}/join/${code}`;
        setInvite({ status: "ready", link, copied: false, trouble: null });
      },
      (error: unknown) => {
        if (current) setInvite({ status: "failed", message: toRepoError(error).message });
      },
    );
    return () => {
      current = false;
    };
  }, [repo, attempt]);

  async function share(link: string) {
    try {
      await navigator.share({ title: "Regulars", text: "Follow my coffees on Regulars", url: link });
    } catch (error) {
      // Closing the share sheet is not a problem worth mentioning.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setInvite({
        status: "ready",
        link,
        copied: false,
        trouble: "The share sheet did not open. Copy the link instead.",
      });
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setInvite({ status: "ready", link, copied: true, trouble: null });
    } catch {
      setInvite({
        status: "ready",
        link,
        copied: false,
        trouble: "This browser did not allow the copy. Select the link above and copy it by hand.",
      });
    }
  }

  return (
    <Dialog title="Invite a friend" size="note" onClose={onClose}>
      <div className={styles.body}>
        <p>Send them this link. When they accept, you follow each other. It works for {INVITE_DAYS} days.</p>
        {invite.status === "making" ? <p role="status">Making your link</p> : null}
        {invite.status === "failed" ? (
          <Message text={invite.message}>
            <button
              type="button"
              className={button.quiet}
              onClick={() => {
                setInvite({ status: "making" });
                setAttempt((count) => count + 1);
              }}
            >
              Make a new link
            </button>
          </Message>
        ) : null}
        {invite.status === "ready" ? (
          <>
            <input
              className={styles.link}
              readOnly
              aria-label="Invite link"
              value={invite.link}
              onFocus={(event) => event.target.select()}
            />
            {invite.trouble ? <Message text={invite.trouble} /> : null}
            {"share" in navigator ? (
              <button type="button" className={button.primary} onClick={() => void share(invite.link)}>
                Share link
              </button>
            ) : null}
            <button type="button" className={button.secondary} onClick={() => void copy(invite.link)}>
              {invite.copied ? <TickIcon /> : null}
              {invite.copied ? "Link copied" : "Copy link"}
            </button>
            <span role="status" className="visually-hidden">
              {invite.copied ? "Link copied" : null}
            </span>
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
