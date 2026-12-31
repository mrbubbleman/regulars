"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { DraftStore } from "@/lib/draft";
import { toRepoError, useRepo } from "@/lib/repo";
import type { Profile, Repo } from "@/lib/types";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import styles from "./account.module.css";
import { TextField } from "./text-field";
import { tidyUsername } from "./username";

export function DeleteAccount({ me, repo }: { me: Profile; repo: Repo }) {
  const { refresh } = useRepo();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={button.secondary} onClick={() => setOpen(true)}>
        Delete my account
      </button>
      {open ? (
        <DeleteDialog
          me={me}
          repo={repo}
          onClose={(hasTried) => {
            setOpen(false);
            // Photos may be gone even though the account is not.
            if (hasTried) void refresh();
          }}
        />
      ) : null}
    </>
  );
}

interface DeleteDialogProps {
  me: Profile;
  repo: Repo;
  onClose: (hasTried: boolean) => void;
}

function DeleteDialog({ me, repo, onClose }: DeleteDialogProps) {
  const router = useRouter();
  const { refresh, setNotice } = useRepo();
  const [typed, setTyped] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [state, setState] = useState<{ status: "idle" | "busy" } | { status: "failed"; message: string }>({
    status: "idle",
  });
  const input = useRef<HTMLInputElement>(null);
  const isBusy = state.status === "busy";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isBusy) return;
    if (tidyUsername(typed) !== me.username) {
      setProblem(`Type ${me.username} to go on.`);
      input.current?.focus();
      return;
    }
    setState({ status: "busy" });
    try {
      await repo.deleteAccount();
    } catch (error) {
      setState({ status: "failed", message: toRepoError(error).message });
      return;
    }
    // From here the account is gone, so nothing below may ask for it to be deleted again.
    await new DraftStore(me.id).clear();
    setNotice({ kind: "done", text: "Account deleted" });
    router.replace("/");
    await refresh();
  }

  return (
    <Dialog
      title="Delete your account?"
      size="note"
      onClose={() => {
        if (!isBusy) onClose(state.status === "failed");
      }}
    >
      <form className={styles.body} onSubmit={(event) => void submit(event)} noValidate>
        <p>
          Your coffees, photos, rankings, lists, likes and comments are deleted for good, and nobody can bring them
          back. A café you added stays only if someone else logged a coffee there.
        </p>
        <TextField
          ref={input}
          id="delete-username"
          label={`Type your username, ${me.username}`}
          problem={problem}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={typed}
          readOnly={isBusy}
          onChange={(event) => {
            setTyped(event.target.value);
            setProblem(null);
          }}
        />
        {state.status === "failed" ? <Message text={state.message} /> : null}
        <button type="submit" className={button.secondary} aria-disabled={isBusy}>
          {isBusy ? "Deleting your account" : state.status === "failed" ? "Try deleting again" : "Delete my account"}
        </button>
        <button
          type="button"
          className={button.quiet}
          aria-disabled={isBusy}
          onClick={() => {
            if (!isBusy) onClose(state.status === "failed");
          }}
        >
          Keep my account
        </button>
      </form>
    </Dialog>
  );
}
