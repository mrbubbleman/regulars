"use client";

import { FLAVOURS } from "@/lib/flavours";
import { DRINKS, VERDICTS } from "@/lib/types";
import { TickIcon, VerdictMark } from "../icons";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { count, VERDICT_WORDS } from "../words";
import { filterCount, NO_FILTERS, type Filters } from "./cafe-view";
import styles from "./filter-sheet.module.css";

interface FilterSheetProps {
  filters: Filters;
  /** How many cafés are left. */
  found: number;
  onChange: (filters: Filters) => void;
  onClose: () => void;
}

function toggled<T>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((other) => other !== item) : [...list, item];
}

/** Changes apply as they are made, behind the sheet, so closing it any way keeps them. */
export function FilterSheet({ filters, found, onChange, onClose }: FilterSheetProps) {
  const active = filterCount(filters);
  return (
    <Dialog title={active > 0 ? `Filters, ${active} on` : "Filters"} size="note" onClose={onClose}>
      <div className={styles.sheet}>
        <Group legend="Verdict">
          {VERDICTS.map((verdict) => (
            <Option
              key={verdict}
              isOn={filters.verdicts.includes(verdict)}
              onToggle={() => onChange({ ...filters, verdicts: toggled(filters.verdicts, verdict) })}
            >
              <VerdictMark verdict={verdict} />
              {VERDICT_WORDS[verdict]}
            </Option>
          ))}
        </Group>
        <Group legend="Drink">
          {DRINKS.map((drink) => (
            <Option
              key={drink}
              isOn={filters.drinks.includes(drink)}
              onToggle={() => onChange({ ...filters, drinks: toggled(filters.drinks, drink) })}
            >
              {drink}
            </Option>
          ))}
        </Group>
        <Group legend="Flavour">
          {FLAVOURS.map(({ id, label, colour }) => (
            <Option
              key={id}
              isOn={filters.flavours.includes(id)}
              onToggle={() => onChange({ ...filters, flavours: toggled(filters.flavours, id) })}
            >
              <svg viewBox="0 0 18 18" className={styles.swatch} aria-hidden="true">
                <circle cx="9" cy="9" r="9" fill={colour} />
              </svg>
              {label}
            </Option>
          ))}
        </Group>
        <div className={styles.foot}>
          <button type="button" className={button.quiet} disabled={active === 0} onClick={() => onChange(NO_FILTERS)}>
            Clear
          </button>
          <button type="button" className={button.primary} onClick={onClose}>
            Show {count(found, "café")}
          </button>
          <p role="status" className="visually-hidden">
            {count(found, "café")}
          </p>
        </div>
      </div>
    </Dialog>
  );
}

function Group({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className={styles.group}>
      <legend>{legend}</legend>
      <div>{children}</div>
    </fieldset>
  );
}

function Option({ isOn, onToggle, children }: { isOn: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <label className={styles.option}>
      <input type="checkbox" checked={isOn} onChange={onToggle} />
      <span>
        {isOn ? <TickIcon /> : null}
        {children}
      </span>
    </label>
  );
}
