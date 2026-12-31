"use client";

import { useState } from "react";
import { useRepo } from "@/lib/repo";
import type { Profile, Relation, Snapshot } from "@/lib/types";
import { followChange, unfollowChange } from "../changes";
import { TickIcon } from "../icons";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import dialog from "./dialogs.module.css";

export function relationTo(snapshot: Snapshot, id: string): Relation {
  if (id === snapshot.me.id) return "me";
  if (snapshot.following.some((person) => person.id === id)) return "following";
  return snapshot.requested.some((person) => person.id === id) ? "requested" : "none";
}

export function FollowButton({ person, snapshot }: { person: Profile; snapshot: Snapshot }) {
  const { act } = useRepo();
  const [asking, setAsking] = useState(false);
  const relation = relationTo(snapshot, person.id);
  const name = <span className="visually-hidden"> {person.name}</span>;

  switch (relation) {
    case "me":
      return null;
    case "none":
      return (
        <button
          type="button"
          className={`${button.primary} ${button.compact}`}
          onClick={() => void act(followChange(person))}
        >
          Follow{name}
        </button>
      );
    case "requested":
      return (
        <button
          type="button"
          className={`${button.secondary} ${button.compact} ${button.settled}`}
          onClick={() => void act(unfollowChange(person))}
        >
          Requested
          <span className="visually-hidden"> to follow {person.name}. Take the request back</span>
        </button>
      );
    case "following":
      return (
        <>
          <button
            type="button"
            className={`${button.secondary} ${button.compact} ${button.settled}`}
            onClick={() => setAsking(true)}
          >
            <TickIcon />
            Following{name}
          </button>
          {asking ? (
            <Dialog title={`Stop following ${person.name}?`} size="note" onClose={() => setAsking(false)}>
              <div className={dialog.body}>
                <p>
                  Their coffees leave your feed and map.
                  {person.visibility === "private"
                    ? " Their account is private, so you would have to ask again."
                    : " You can follow them again, but may then see only what their public page shows."}
                </p>
                <button
                  type="button"
                  className={button.secondary}
                  onClick={() => {
                    setAsking(false);
                    void act(unfollowChange(person));
                  }}
                >
                  Stop following
                </button>
                <button type="button" className={button.quiet} onClick={() => setAsking(false)}>
                  Keep following
                </button>
              </div>
            </Dialog>
          ) : null}
        </>
      );
  }
}
