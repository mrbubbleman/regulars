// One set: 24 grid, 2 px round strokes, drawn for this app.
import type { ReactNode } from "react";
import type { Verdict } from "@/lib/types";
import styles from "./icons.module.css";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={styles.icon}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const CameraIcon = () => (
  <Icon>
    <path d="M3 9.5A1.5 1.5 0 0 1 4.5 8H7l1.6-2.5h6.8L17 8h2.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z" />
    <circle cx="12" cy="13.2" r="3.2" />
  </Icon>
);
export const BackIcon = () => (
  <Icon>
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </Icon>
);
export const TickIcon = () => (
  <Icon>
    <path d="m5.5 12.5 4.3 4.3 8.7-9.6" />
  </Icon>
);
export const AlertIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.2M12 16.4v.1" />
  </Icon>
);
export const SearchIcon = () => (
  <Icon>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 4.8 4.8" />
  </Icon>
);
export const LocateIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="6.5" />
    <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
  </Icon>
);
export const PlusIcon = () => (
  <Icon>
    <path d="M12 5.5v13M5.5 12h13" />
  </Icon>
);
export const MinusIcon = () => (
  <Icon>
    <path d="M5.5 12h13" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon>
    <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
  </Icon>
);
const TURN = { up: undefined, right: "rotate(90 12 12)", down: "rotate(180 12 12)", left: "rotate(270 12 12)" };
export const NudgeIcon = ({ towards }: { towards: keyof typeof TURN }) => (
  <Icon>
    <path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5" transform={TURN[towards]} />
  </Icon>
);

export const FilterIcon = () => (
  <Icon>
    <path d="M4 7.5h9M19 7.5h1M4 16.5h1M11 16.5h9" />
    <circle cx="16" cy="7.5" r="2.6" />
    <circle cx="8" cy="16.5" r="2.6" />
  </Icon>
);
export const MoreIcon = () => (
  <Icon>
    <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.4" />
  </Icon>
);
export const DirectionsIcon = () => (
  <Icon>
    <path d="M6.5 20v-6.5a3 3 0 0 1 3-3H18M14 6l4.5 4.5L14 15" />
  </Icon>
);
export const LikeIcon = ({ filled }: { filled: boolean }) => (
  <Icon>
    <path
      d="M12 19.5C6.5 15.8 3.8 12.8 3.8 9.3A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8.2 2.3c0 3.5-2.7 6.5-8.2 10.2Z"
      fill={filled ? "currentColor" : "none"}
    />
  </Icon>
);
export const CommentIcon = () => (
  <Icon>
    <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 3.5V16h-1A1.5 1.5 0 0 1 4 14.5Z" />
  </Icon>
);
export const PeopleIcon = () => (
  <Icon>
    <circle cx="9" cy="8.5" r="3.5" />
    <path d="M2.8 19.5c.4-3.6 2.8-5.5 6.2-5.5 1.6 0 3 .4 4 1.2M18 13v6M15 16h6" />
  </Icon>
);

/** The tab icons are drawn solid when their tab is open, so the difference is shape as well as colour. */
export const FeedIcon = ({ filled }: { filled: boolean }) => (
  <Icon>
    <circle cx="6.2" cy="7.2" r="2.7" fill={filled ? "currentColor" : "none"} />
    <circle cx="6.2" cy="16.8" r="2.7" fill={filled ? "currentColor" : "none"} />
    <path d="M13 7.2h7.5M13 16.8h7.5" strokeWidth={filled ? 3.4 : 2} />
  </Icon>
);
export const MapIcon = ({ filled }: { filled: boolean }) => (
  <Icon>
    <path
      d="M12 21c-4.4-4.8-6.8-8.2-6.8-11.2a6.8 6.8 0 0 1 13.6 0C18.8 12.8 16.4 16.2 12 21Z"
      fill={filled ? "currentColor" : "none"}
    />
    <circle cx="12" cy="9.8" r="2" fill={filled ? "var(--white)" : "none"} stroke={filled ? "none" : undefined} />
  </Icon>
);
export const BoardIcon = ({ filled }: { filled: boolean }) => (
  <Icon>
    <path d="M3.5 20v-6h5.700V7.500h5.600V11h5.700v9Z" fill={filled ? "currentColor" : "none"} />
    {filled ? null : <path d="M9.2 14v6M14.8 11v9" />}
  </Icon>
);

/** A cherry on its stem, a half-filled disc, and an open ring like the one a cup leaves. Rims follow the same idea. */
export function VerdictMark({ verdict }: { verdict: Verdict }) {
  return (
    <svg viewBox="0 0 24 24" className={styles.mark} data-verdict={verdict} fill="none" aria-hidden="true">
      {verdict === "back" ? (
        <>
          <circle cx="10" cy="15.5" r="6.5" fill="currentColor" />
          <path d="M10.5 10.5C11 6.5 13.5 3.8 18 3" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </>
      ) : (
        <circle cx="12" cy="13" r="7" stroke="currentColor" strokeWidth="2.6" />
      )}
      {verdict === "fine" ? <path d="M12 6a7 7 0 0 0 0 14Z" fill="currentColor" /> : null}
    </svg>
  );
}
