"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { toRepoError } from "@/lib/repo";
import { MAX_CITY, MAX_NAME, type ProfileEdit } from "@/lib/types";
import { TickIcon } from "../icons";
import button from "../ui/button.module.css";
import { Message } from "../ui/message";
import styles from "./account.module.css";
import { TextField } from "./text-field";
import { suggestUsername, tidyUsername, usernameProblem } from "./username";

type ProfileText = Omit<ProfileEdit, "visibility">;

interface ProfileFormProps {
  /** Null for a new account, whose username is suggested from the name. */
  start: ProfileText | null;
  submit: string;
  submitting: string;
  usernameHint?: string;
  onName?: (name: string) => void;
  /** A rejection is shown here, beside the username when that is what was refused. */
  onSave: (text: ProfileText) => Promise<void>;
  /** Between the fields and the button. */
  children?: ReactNode;
}

export function ProfileForm({ start, submit, submitting, usernameHint, onName, onSave, children }: ProfileFormProps) {
  const [name, setName] = useState(start?.name ?? "");
  const [username, setUsername] = useState(start?.username ?? "");
  const [homeCity, setHomeCity] = useState(start?.homeCity ?? "");
  /** Until someone writes a username of their own, it follows the name. */
  const [isSuggesting, setIsSuggesting] = useState(start === null);
  const [problem, setProblem] = useState<{ name: string | null; username: string | null }>({
    name: null,
    username: null,
  });
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const usernameInput = useRef<HTMLInputElement>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    const found = { name: name.trim() === "" ? "Enter your name." : null, username: usernameProblem(username) };
    setProblem(found);
    setTrouble(null);
    if (found.name) return nameInput.current?.focus();
    if (found.username) return usernameInput.current?.focus();
    setIsSaving(true);
    try {
      await onSave({ name: name.trim(), username, homeCity: homeCity.trim() || null });
    } catch (error) {
      const { code, message } = toRepoError(error);
      if (code === "username-taken") {
        setProblem({ name: null, username: message });
        usernameInput.current?.focus();
      } else {
        setTrouble(message);
      }
    }
    setIsSaving(false);
  }

  return (
    <form className={styles.form} onSubmit={(event) => void save(event)} noValidate>
      <TextField
        ref={nameInput}
        id="profile-name"
        label="Name"
        hint="What your friends call you."
        problem={problem.name}
        name="name"
        autoComplete="name"
        maxLength={MAX_NAME}
        value={name}
        onChange={(event) => {
          const next = event.target.value;
          setName(next);
          onName?.(next);
          if (isSuggesting) setUsername(suggestUsername(next));
          setProblem((now) => ({ name: null, username: isSuggesting ? null : now.username }));
        }}
      />
      <TextField
        ref={usernameInput}
        id="profile-username"
        label="Username"
        hint={<UsernameHint username={username} isNew={username !== start?.username} usual={usernameHint} />}
        problem={problem.username}
        live
        name="username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={username}
        onChange={(event) => {
          setUsername(tidyUsername(event.target.value));
          setIsSuggesting(false);
          setProblem((now) => ({ ...now, username: null }));
        }}
      />
      <TextField
        id="profile-city"
        label="Home city, if you like"
        hint="Shown on your page, and picks your city’s leaderboard."
        problem={null}
        name="city"
        autoComplete="address-level2"
        maxLength={MAX_CITY}
        value={homeCity}
        onChange={(event) => setHomeCity(event.target.value)}
      />
      {children}
      {trouble ? <Message text={trouble} /> : null}
      <button type="submit" className={button.primary} aria-disabled={isSaving}>
        {isSaving ? submitting : submit}
      </button>
    </form>
  );
}

/** The rules, then what is still wrong with what has been typed. */
function UsernameHint({ username, isNew, usual }: { username: string; isNew: boolean; usual: string | undefined }) {
  if (!isNew || username === "") return usual ?? "3 to 20 characters: a to z, 0 to 9 and underscore.";
  const problem = usernameProblem(username);
  if (problem) return problem;
  return (
    <>
      <TickIcon />
      Fits the rules. Saving checks that it is free.
    </>
  );
}
