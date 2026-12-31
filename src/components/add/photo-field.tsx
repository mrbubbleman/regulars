"use client";

import { useRef } from "react";
import { CameraIcon } from "../icons";
import button from "../ui/button.module.css";
import { Message } from "../ui/message";
import styles from "./photo-field.module.css";

type PhotoShown =
  { status: "none" } | { status: "reading" } | { status: "ready"; url: string } | { status: "failed"; message: string };

interface PhotoFieldProps {
  photo: PhotoShown;
  onChoose: (file: File) => void;
  onRemove: () => void;
}

/** No capture attribute, so phones offer both the camera and the library. Neither needs a permission prompt first. */
export function PhotoField({ photo, onChoose, onRemove }: PhotoFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const open = () => input.current?.click();

  return (
    <div className={styles.field}>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so that choosing the same file again counts as a change.
          event.target.value = "";
          if (file) onChoose(file);
        }}
      />
      {photo.status === "ready" ? (
        <div className={styles.chosen}>
          {/* A blob: URL made on this device, or the one already saved. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt="Your coffee" />
          <div>
            <button type="button" className={button.quiet} onClick={open}>
              Change photo
            </button>
            <button type="button" className={button.quiet} onClick={onRemove}>
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className={styles.add} onClick={open} aria-busy={photo.status === "reading"}>
          <CameraIcon />
          {photo.status === "reading" ? "Getting the photo ready" : "Add a photo"}
        </button>
      )}
      <p role="status" className="visually-hidden">
        {photo.status === "reading" ? "Getting the photo ready" : null}
      </p>
      {photo.status === "failed" ? <Message text={photo.message} /> : null}
    </div>
  );
}
