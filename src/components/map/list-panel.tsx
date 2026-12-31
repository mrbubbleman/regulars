"use client";

import { useLayoutEffect, useRef, type PointerEvent, type ReactNode, type Ref } from "react";
import styles from "./list-panel.module.css";

export type PanelHeight = "peek" | "half" | "full";

const NEXT: Record<PanelHeight, { to: PanelHeight; label: string }> = {
  peek: { to: "half", label: "Show the list" },
  half: { to: "full", label: "Show more of the list" },
  full: { to: "half", label: "Show the map" },
};
const ORDER: readonly PanelHeight[] = ["peek", "half", "full"];

/** Further than a tap can wander, in pixels. */
const DRAG_FROM = 6;
/** Far enough to mean it. */
const DRAG_TO_CHANGE = 48;

interface ListPanelProps {
  ref?: Ref<HTMLElement>;
  height: PanelHeight;
  onHeight: (height: PanelHeight) => void;
  /** False when there is no map to make room for. */
  overMap: boolean;
  children: ReactNode;
}

/** Over the map on a phone, with three heights. Beside it on a wide screen, where the handle is hidden. */
export function ListPanel({ ref, height, onHeight, overMap, children }: ListPanelProps) {
  const inner = useRef<HTMLDivElement>(null);
  const drag = useRef<{ from: number; by: number } | null>(null);
  /** Where the top edge was before the height changed. */
  const lastTop = useRef<number | null>(null);

  useLayoutEffect(() => {
    const panel = inner.current;
    if (!panel || lastTop.current === null) return;
    const distance = lastTop.current - panel.getBoundingClientRect().top;
    lastTop.current = null;
    const duration = parseFloat(getComputedStyle(panel).transitionDuration) * 1000;
    if (distance === 0 || !duration) return;
    panel.animate([{ transform: `translateY(${distance}px)` }, { transform: "none" }], {
      duration,
      easing: getComputedStyle(panel).transitionTimingFunction,
    });
  }, [height]);

  function change(to: PanelHeight) {
    lastTop.current = inner.current?.getBoundingClientRect().top ?? null;
    if (inner.current) inner.current.style.transform = "";
    if (to !== height) onHeight(to);
  }

  function move(event: PointerEvent) {
    if (!drag.current || !inner.current) return;
    drag.current.by = event.clientY - drag.current.from;
    if (Math.abs(drag.current.by) > DRAG_FROM) inner.current.style.transform = `translateY(${drag.current.by}px)`;
  }

  function release() {
    const by = drag.current?.by ?? 0;
    if (Math.abs(by) <= DRAG_FROM) return;
    const steps = Math.abs(by) < DRAG_TO_CHANGE ? 0 : by < 0 ? 1 : -1;
    change(ORDER[ORDER.indexOf(height) + steps] ?? height);
  }

  const next = NEXT[height];
  return (
    <section className={styles.panel} ref={ref} aria-label="Cafés">
      <div className={styles.inner} ref={inner} data-over-map={overMap}>
        <button
          type="button"
          className={styles.handle}
          onPointerDown={(event) => {
            drag.current = { from: event.clientY, by: 0 };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={move}
          onPointerUp={release}
          onPointerCancel={() => {
            drag.current = null;
            change(height);
          }}
          onClick={() => {
            // The click that ends a drag has already been dealt with.
            const dragged = Math.abs(drag.current?.by ?? 0) > DRAG_FROM;
            drag.current = null;
            if (!dragged) change(next.to);
          }}
        >
          <span className={height === "half" ? "visually-hidden" : undefined}>{next.label}</span>
          {height === "half" ? <span className={styles.grip} /> : null}
        </button>
        {children}
      </div>
    </section>
  );
}
