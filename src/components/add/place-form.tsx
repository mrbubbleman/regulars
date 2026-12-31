"use client";

import dynamic from "next/dynamic";
import { useId, useRef, useState, type FormEvent } from "react";
import { toRepoError } from "@/lib/repo";
import { MAX_ADDRESS, MAX_CAFE_NAME, type LatLng, type NewCafe } from "@/lib/types";
import { LocateIcon } from "../icons";
import { FALLBACK_CENTRE } from "../map/map-style";
import button from "../ui/button.module.css";
import { Message } from "../ui/message";
import { locate } from "./locate";
import styles from "./place-form.module.css";

const PlacePicker = dynamic(() => import("./place-picker"), { ssr: false });

type Locating = { status: "idle" } | { status: "locating" } | { status: "failed"; message: string };

interface PlaceFormProps {
  /** Whatever was being searched for. */
  name: string;
  centre: LatLng | null;
  onChoose: (cafe: NewCafe) => void;
  onBack: () => void;
}

export function PlaceForm({ name: startName, centre, onChoose, onBack }: PlaceFormProps) {
  const [name, setName] = useState(startName);
  const [address, setAddress] = useState("");
  /** Null until someone puts the pin somewhere. Saving where it happened to start would be a wrong place. */
  const [pin, setPin] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState<Locating>({ status: "idle" });
  const [problem, setProblem] = useState<"name" | "pin" | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const pinHint = useRef<HTMLParagraphElement>(null);
  const id = useId();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() === "") {
      setProblem("name");
      nameInput.current?.focus();
    } else if (!pin) {
      setProblem("pin");
      pinHint.current?.focus();
    } else {
      onChoose({ placeRef: null, name: name.trim(), address: address.trim() || null, ...pin });
    }
  }

  async function pinMyLocation() {
    setLocating({ status: "locating" });
    try {
      setPin(await locate());
      setProblem(null);
      setLocating({ status: "idle" });
    } catch (error) {
      setLocating({ status: "failed", message: toRepoError(error).message });
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.field}>
        <label htmlFor={`${id}name`}>Name</label>
        <input
          ref={nameInput}
          id={`${id}name`}
          value={name}
          maxLength={MAX_CAFE_NAME}
          autoComplete="off"
          aria-invalid={problem === "name"}
          aria-describedby={problem === "name" ? `${id}name-problem` : undefined}
          onChange={(event) => {
            setName(event.target.value);
            if (problem === "name") setProblem(null);
          }}
        />
        {problem === "name" ? (
          <p id={`${id}name-problem`} className={styles.problem}>
            Give the café a name.
          </p>
        ) : null}
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}address`}>Street or landmark, if it helps</label>
        <input
          id={`${id}address`}
          value={address}
          maxLength={MAX_ADDRESS}
          autoComplete="off"
          onChange={(event) => setAddress(event.target.value)}
        />
      </div>
      <fieldset className={styles.field}>
        <legend>Where it is</legend>
        <p ref={pinHint} tabIndex={-1} className={problem === "pin" ? styles.problem : styles.hint}>
          {problem === "pin" ? "Put the pin where the café is. " : null}
          Tap the map or drag the pin. The arrows move it a little at a time.
        </p>
        <PlacePicker
          pin={pin}
          centre={centre ?? FALLBACK_CENTRE}
          onMove={(at) => {
            setPin(at);
            setProblem(null);
          }}
        />
        <button
          type="button"
          className={button.secondary}
          disabled={locating.status === "locating"}
          onClick={() => void pinMyLocation()}
        >
          <LocateIcon />
          {locating.status === "locating" ? "Finding you" : "Put the pin where I am"}
        </button>
        {locating.status === "failed" ? <Message text={locating.message} /> : null}
      </fieldset>
      <div className={styles.actions}>
        <button type="submit" className={button.primary}>
          Use this café
        </button>
        <button type="button" className={button.quiet} onClick={onBack}>
          Back to search
        </button>
      </div>
      <p className={styles.hint}>Only you and your friends can see places you add by hand.</p>
    </form>
  );
}
