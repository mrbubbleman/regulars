import { DRINKS, VERDICTS, type Drink, type Verdict } from "@/lib/types";
import { VerdictMark } from "../icons";
import { VERDICT_WORDS } from "../words";
import { Field } from "./field";
import styles from "./choices.module.css";

interface DrinkFieldProps {
  drink: Drink | null;
  hint: string | undefined;
  problem: string | null;
  onChange: (drink: Drink) => void;
}

export function DrinkField({ drink, hint, problem, onChange }: DrinkFieldProps) {
  return (
    <Field id="drink" label="Drink" hint={hint} problem={problem}>
      <div className={styles.tray}>
        {DRINKS.map((name) => (
          <label key={name}>
            <input type="radio" name="drink" checked={drink === name} onChange={() => onChange(name)} />
            <span>{name}</span>
          </label>
        ))}
      </div>
    </Field>
  );
}

interface VerdictFieldProps {
  verdict: Verdict | null;
  problem: string | null;
  onChange: (verdict: Verdict) => void;
}

export function VerdictField({ verdict, problem, onChange }: VerdictFieldProps) {
  return (
    <Field id="verdict" label="Would you go back?" problem={problem}>
      <div className={styles.verdicts}>
        {VERDICTS.map((name) => (
          <label key={name} data-verdict={name}>
            <input type="radio" name="verdict" checked={verdict === name} onChange={() => onChange(name)} />
            <span>
              <VerdictMark verdict={name} />
              {VERDICT_WORDS[name]}
            </span>
          </label>
        ))}
      </div>
    </Field>
  );
}
