// One set: 24 grid, 2 px round strokes, drawn for this app.
import type { ReactNode } from "react";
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

/** A cherry on its stem for "I'd go back", an open ring like the one a cup leaves for "Once was enough". */
export function VerdictMark({ goBack }: { goBack: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={styles.mark} data-go-back={goBack} fill="none" aria-hidden="true">
      {goBack ? (
        <>
          <circle cx="10" cy="15.5" r="6.5" fill="currentColor" />
          <path d="M10.5 10.5C11 6.5 13.5 3.8 18 3" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </>
      ) : (
        <circle cx="12" cy="13" r="7" stroke="currentColor" strokeWidth="2.6" />
      )}
    </svg>
  );
}
