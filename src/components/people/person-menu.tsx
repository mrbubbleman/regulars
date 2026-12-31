"use client";

import { useState } from "react";
import type { Profile, Snapshot } from "@/lib/types";
import { blockChange, removeFollowerChange } from "../changes";
import { MoreIcon } from "../icons";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import styles from "./dialogs.module.css";
import { ReportDialog } from "./report-dialog";
import { useConfirmed } from "./use-confirmed";

interface PersonMenuProps {
  person: Profile;
  snapshot: Snapshot;
  /** After removing or blocking, when what this menu belonged to may be gone. */
  onGone: () => void;
}

/** Everything about a person that is rare or hard to undo. Opens at the bottom of a phone, within reach. */
export function PersonMenu({ person, snapshot, onGone }: PersonMenuProps) {
  const confirmed = useConfirmed();
  const [open, setOpen] = useState<"closed" | "menu" | "remove" | "block" | "report">("closed");
  const close = () => setOpen("closed");
  const followsMe = snapshot.followers.some(({ id }) => id === person.id);

  return (
    <>
      <button type="button" className={styles.more} aria-haspopup="dialog" onClick={() => setOpen("menu")}>
        <MoreIcon />
        <span className="visually-hidden">More about {person.name}</span>
      </button>
      {open === "menu" ? (
        <Dialog title={person.name} size="note" onClose={close}>
          <div className={styles.menu}>
            {followsMe ? (
              <button type="button" onClick={() => setOpen("remove")}>
                Remove from your followers
              </button>
            ) : null}
            <button type="button" onClick={() => setOpen("report")}>
              Report
            </button>
            <button type="button" onClick={() => setOpen("block")}>
              Block
            </button>
          </div>
        </Dialog>
      ) : null}
      {open === "remove" ? (
        <Dialog title={`Remove ${person.name}?`} size="note" onClose={close}>
          <div className={styles.body}>
            <p>
              {snapshot.me.visibility === "private"
                ? "They no longer see your coffees, and have to ask if they want to follow you again."
                : "They stop following you. Your account is public, so they can still see your page and follow you again. Block them to stop that."}
            </p>
            <p>Invites you have sent stop working, so nobody can come back by an old link.</p>
            <button
              type="button"
              className={button.secondary}
              onClick={() => {
                close();
                confirmed(removeFollowerChange(person), `Removed ${person.name} from your followers`);
                onGone();
              }}
            >
              Remove
            </button>
            <button type="button" className={button.quiet} onClick={close}>
              Keep as a follower
            </button>
          </div>
        </Dialog>
      ) : null}
      {open === "block" ? (
        <Dialog title={`Block ${person.name}?`} size="note" onClose={close}>
          <div className={styles.body}>
            <p>
              You stop following each other and cannot see each other anywhere. Likes and comments between you are
              removed for good. They are not told.
            </p>
            <p>Invites you have sent stop working, so nobody can come back by an old link.</p>
            <button
              type="button"
              className={button.secondary}
              onClick={() => {
                close();
                confirmed(blockChange(person), `Blocked ${person.name}`);
                onGone();
              }}
            >
              Block
            </button>
            <button type="button" className={button.quiet} onClick={close}>
              Do not block
            </button>
          </div>
        </Dialog>
      ) : null}
      {open === "report" ? (
        <ReportDialog what={person.name} target={{ kind: "person", id: person.id }} onClose={close} />
      ) : null}
    </>
  );
}
