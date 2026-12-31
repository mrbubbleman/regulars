import { useId } from "react";
import type { FlavourWeight } from "@/lib/types";
import { blend, MARBLING } from "./crema";
import styles from "./cup.module.css";

/** What the rim says. Always repeat it in words. */
export type Rim = "go-back" | "once" | "undecided";

const RIM: Record<Rim, string> = {
  "go-back": "var(--cherry)",
  once: "var(--ink)",
  undecided: "var(--steel)",
};

export type Level = 0 | 1 | 2 | 3 | 4;

const BUBBLES = [
  [27, 58, 1.5],
  [30.5, 62.5, 0.9],
  [25.8, 53.4, 0.8],
  [66, 71.5, 1.2],
  [62, 74, 0.7],
  [70.5, 34, 0.9],
] as const;

export interface CupProps {
  flavours: readonly FlavourWeight[];
  rim: Rim;
  /** Small cups get a heavier rim and lose the fine detail. */
  detail: "small" | "large";
  /** Only while logging. A finished cup is full. */
  level?: Level;
  className?: string;
}

/** The cup from above. It is decoration: whatever it shows must also be in the text beside it. */
export function Cup({ flavours, rim, detail, level, className }: CupProps) {
  const id = useId();
  const crema = blend(flavours);
  const small = detail === "small";
  const wall = small ? 33 : 36.5;
  const surface = small ? 28.5 : 31.5;

  return (
    <svg viewBox="0 0 100 100" className={className ? `${styles.cup} ${className}` : styles.cup} aria-hidden="true">
      <defs>
        <clipPath id={`${id}c`}>
          <circle cx="50" cy="50" r={surface - (small ? 1.6 : 1.3)} />
        </clipPath>
        <clipPath id={`${id}w`}>
          <circle cx="50" cy="50" r={wall} />
        </clipPath>
        <filter id={`${id}b`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={small ? 2 : 2.8} />
        </filter>
        <filter id={`${id}t`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="0.7" />
        </filter>
      </defs>

      <g opacity="0.16" transform="translate(2 3)" fill="var(--ink)">
        <circle cx="50" cy="50" r="40" />
        <rect x="80" y="42" width="21" height="16" rx="6.5" transform="rotate(35 50 50)" />
      </g>

      <g transform="rotate(35 50 50)">
        <rect x="80" y="42" width="20.5" height="16" rx="6.5" fill={RIM[rim]} />
        <rect
          x="80"
          y={small ? 46 : 45}
          width={small ? 16 : 17.5}
          height={small ? 8 : 10}
          rx="3.6"
          fill="var(--white)"
        />
      </g>

      <circle cx="50" cy="50" r="40" fill={RIM[rim]} />
      <g clipPath={`url(#${id}w)`}>
        <circle cx="50" cy="50" r={wall} fill="var(--line)" />
        <circle cx="52.4" cy="53" r={wall} fill="var(--white)" />
        {/* The base, seen when the cup is empty or part full. */}
        <circle cx="50" cy="50" r="23" fill="var(--glaze)" />
        <circle cx="50.8" cy="51" r="22" fill="var(--milk)" />
      </g>

      <g className={styles.coffee} data-level={level ?? 4}>
        {crema ? (
          <>
            <circle cx="50" cy="50" r={surface} fill="var(--cup-coffee)" />
            <g clipPath={`url(#${id}c)`}>
              <circle cx="50" cy="50" r={surface} fill={crema.base} />
              <g filter={`url(#${id}b)`}>
                {crema.arms.map((arm) => (
                  <path key={arm.path} d={arm.path} fill={arm.colour} />
                ))}
                {MARBLING.map((path) => (
                  <path key={path} d={path} fill="var(--cup-coffee)" opacity="0.2" />
                ))}
              </g>
              <g filter={`url(#${id}t)`} fill="none" stroke="var(--cup-foam)" strokeLinecap="round">
                {crema.threads.map((thread) => (
                  <path key={thread} d={thread} strokeWidth="1.2" opacity="0.42" />
                ))}
              </g>
              {/* The meniscus: crema darkens where it thins out against the wall. */}
              <circle
                cx="50"
                cy="50"
                r={surface - 1.6}
                fill="none"
                stroke="var(--cup-coffee)"
                strokeWidth="5"
                opacity="0.4"
                filter={`url(#${id}t)`}
              />
              {small ? null : (
                <g fill="none" stroke="var(--cup-foam)" strokeWidth="0.6" opacity="0.75">
                  {BUBBLES.map(([x, y, r]) => (
                    <circle key={x} cx={x} cy={y} r={r} />
                  ))}
                </g>
              )}
            </g>
          </>
        ) : null}
      </g>

      <path
        d="M17.6 38.2A34.5 34.5 0 0 1 34 19.3"
        transform={small ? undefined : "translate(-2.6 -2.6)"}
        fill="none"
        stroke="var(--white)"
        strokeWidth={small ? 2.6 : 1.5}
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}
