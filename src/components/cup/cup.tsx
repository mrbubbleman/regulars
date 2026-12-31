import { useId } from "react";
import type { FlavourWeight, Verdict } from "@/lib/types";
import { blend, MARBLING } from "./crema";
import styles from "./cup.module.css";

/**
 * What the rim says: how much of it is painted. All of it in cherry for "I'd go back", half of it for "It was all
 * right", only the outline for "Once was enough". Plain steel when there is no verdict, as on a person's cup.
 */
export type Rim = Verdict | "none";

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
  const wall = small ? 31.5 : 34.5;
  const surface = small ? 27.5 : 30.5;
  const isSolid = rim === "back" || rim === "none";
  const paint = rim === "back" ? "var(--cherry)" : rim === "none" ? "var(--steel)" : "var(--ink)";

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
        <rect x="80" y="42" width="20.5" height="16" rx="6.5" fill={paint} />
        <rect
          x="80"
          y={small ? 46 : 45}
          width={small ? 16 : 17.5}
          height={small ? 8 : 10}
          rx="3.6"
          fill="var(--white)"
        />
      </g>

      <circle cx="50" cy="50" r="40" fill={paint} />
      {isSolid ? null : (
        <>
          <circle cx="50" cy="50" r={small ? 37.2 : 38.4} fill="var(--white)" />
          {rim === "fine" ? <path d="M50 10A40 40 0 0 0 50 90Z" fill={paint} transform="rotate(-45 50 50)" /> : null}
          <circle cx="50" cy="50" r={wall + (small ? 2 : 1.3)} fill={paint} />
        </>
      )}
      <g clipPath={`url(#${id}w)`}>
        <circle cx="50" cy="50" r={wall} fill="var(--line)" />
        <circle cx="52.4" cy="53" r={wall} fill="var(--white)" />
        {/* The base, seen when the cup is empty or part full. */}
        <circle cx="50" cy="50" r="22" fill="var(--glaze)" />
        <circle cx="50.8" cy="51" r="21" fill="var(--milk)" />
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
        d="M16.4 37.4A36 36 0 0 1 33.5 18"
        transform={small ? undefined : "translate(-1 -1)"}
        fill="none"
        stroke="var(--white)"
        strokeWidth={small ? 2.6 : 1.5}
        strokeLinecap="round"
        opacity="0.85"
      />
    </svg>
  );
}
