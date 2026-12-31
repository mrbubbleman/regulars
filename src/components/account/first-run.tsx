"use client";

import { useEffect, useRef, useState } from "react";
import { toRepoError, useRepo } from "@/lib/repo";
import type { Repo } from "@/lib/types";
import button from "../ui/button.module.css";
import styles from "./account.module.css";
import { NameCup } from "./name-cup";
import { ProfileForm } from "./profile-form";
import { Welcome } from "./welcome";

export function FirstRun({ repo, invited }: { repo: Repo; invited: boolean }) {
  const { auth, demo, refresh, setNotice } = useRepo();
  const [name, setName] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  // It replaces the page someone was on, and with it whatever had the focus.
  useEffect(() => heading.current?.focus(), []);

  async function leave(action: () => Promise<void>) {
    try {
      await action();
      await refresh();
    } catch (error) {
      setNotice({ kind: "failed", text: toRepoError(error).message });
    }
  }

  return (
    <Welcome cup={<NameCup name={name} />}>
      <h1 ref={heading} tabIndex={-1}>
        Who is this cup for?
      </h1>
      {invited ? <p>Choose a name, then see who invited you.</p> : null}
      <ProfileForm
        start={null}
        submit="Make my account"
        submitting="Making your account"
        onName={setName}
        onSave={async (text) => {
          await repo.saveProfile({ ...text, visibility: "private" });
          await refresh();
        }}
      >
        <p className={styles.promise}>
          <strong>Your account starts private.</strong> Only people you approve or invite see your coffees. Anyone on
          Regulars can find your name and username. You can change this in settings.
        </p>
      </ProfileForm>
      {auth ? (
        <button type="button" className={button.quiet} onClick={() => void leave(() => auth.signOut())}>
          Sign out and use another email
        </button>
      ) : null}
      {demo ? (
        <button type="button" className={button.quiet} onClick={() => void leave(() => demo.reset())}>
          Go back to the sample data
        </button>
      ) : null}
    </Welcome>
  );
}
