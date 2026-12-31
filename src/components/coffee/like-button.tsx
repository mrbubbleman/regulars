"use client";

import { useRepo } from "@/lib/repo";
import { likeChange } from "../changes";
import { LikeIcon } from "../icons";
import { count } from "../words";
import styles from "./actions.module.css";

interface LikeButtonProps {
  coffeeId: string;
  /** "Priya’s flat white at Tidewheel", so the button makes sense when it is read out alone. */
  what: string;
  liked: boolean;
  likes: number;
}

export function LikeButton({ coffeeId, what, liked, likes }: LikeButtonProps) {
  const { act } = useRepo();
  return (
    <button
      type="button"
      className={styles.action}
      aria-pressed={liked}
      onClick={() => void act(likeChange(coffeeId, !liked))}
    >
      <LikeIcon filled={liked} />
      <span className="visually-hidden">
        Like {what}, {count(likes, "like")}
      </span>
      <span aria-hidden="true">{likes > 0 ? likes : "Like"}</span>
    </button>
  );
}
