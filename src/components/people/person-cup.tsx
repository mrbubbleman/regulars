import { tasteProfile } from "@/lib/taste";
import type { FlavourWeight, Profile, Snapshot } from "@/lib/types";
import { Cup } from "../cup/cup";
import styles from "./person-cup.module.css";

const palates = new WeakMap<Snapshot, ReadonlyMap<string, FlavourWeight[]>>();

/** Everyone's palate, worked out once per snapshot, because a feed shows the same few people many times. */
function palatesOf(snapshot: Snapshot): ReadonlyMap<string, FlavourWeight[]> {
  const known = palates.get(snapshot);
  if (known) return known;
  const made = new Map(
    [snapshot.me, ...snapshot.following].map(({ id }) => [
      id,
      tasteProfile(snapshot.coffees.filter((coffee) => coffee.userId === id)),
    ]),
  );
  palates.set(snapshot, made);
  return made;
}

interface PersonCupProps {
  person: Profile | null;
  snapshot: Snapshot | null;
  className?: string;
}

/** A person is the cup of everything they drink. Until I can see their coffees it is empty, with their initial in it. */
export function PersonCup({ person, snapshot, className }: PersonCupProps) {
  const palate = (person && snapshot && palatesOf(snapshot).get(person.id)) ?? [];
  return (
    <span className={className ? `${styles.person} ${className}` : styles.person} aria-hidden="true">
      <Cup flavours={palate} rim="none" detail="small" />
      {person && palate.length === 0 ? <span>{person.name.charAt(0)}</span> : null}
    </span>
  );
}
