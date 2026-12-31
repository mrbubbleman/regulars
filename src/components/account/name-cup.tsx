import type { FlavourWeight } from "@/lib/types";
import { Cup } from "../cup/cup";
import styles from "./account.module.css";

interface NameCupProps {
  name: string;
  palate?: readonly FlavourWeight[];
}

/** Someone's cup, large. Without coffees to show it is empty, with their initial in it. */
export function NameCup({ name, palate = [] }: NameCupProps) {
  const [initial = ""] = name.trim();
  return (
    <span className={styles.nameCup}>
      <Cup flavours={palate} rim="none" detail="large" />
      {palate.length === 0 ? <span>{initial.toUpperCase()}</span> : null}
    </span>
  );
}
