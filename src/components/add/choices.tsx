import { DRINKS, type Drink } from "@/lib/types";
import { VerdictMark } from "../icons";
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
  goBack: boolean | null;
  problem: string | null;
  onChange: (goBack: boolean) => void;
}

export function VerdictField({ goBack, problem, onChange }: VerdictFieldProps) {
  return (
    <Field id="verdict" label="Verdict" problem={problem} quiet>
      <div className={styles.verdicts}>
        <label className={styles.goBack}>
          <input type="radio" name="verdict" checked={goBack === true} onChange={() => onChange(true)} />
          <span>
            <VerdictMark goBack />
            I’d go back
          </span>
        </label>
        <label className={styles.once}>
          <input type="radio" name="verdict" checked={goBack === false} onChange={() => onChange(false)} />
          <span>
            <VerdictMark goBack={false} />
            Once was enough
          </span>
        </label>
      </div>
    </Field>
  );
}
