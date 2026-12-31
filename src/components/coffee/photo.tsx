"use client";

import { useRef } from "react";
import { useRepo } from "@/lib/repo";
import styles from "./photo.module.css";

/** Links to photos run out after an hour, so one that fails is asked for again, once. */
export function Photo({ src, alt }: { src: string; alt: string }) {
  const { refresh } = useRepo();
  const failed = useRef<string | null>(null);
  return (
    // Already sized on the device, and often a data: URL, so there is nothing for next/image to do.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={styles.photo}
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => {
        if (failed.current !== null) return;
        failed.current = src;
        void refresh();
      }}
    />
  );
}
