import Link from "next/link";
import type { ReactNode } from "react";
import type { Cafe, Coffee, Profile, Snapshot } from "@/lib/types";
import { evenly } from "../cup/crema";
import { Cup } from "../cup/cup";
import { CommentIcon, VerdictMark } from "../icons";
import { Score } from "../ui/score";
import { cafeHref, coffeeHref, personHref, viewOf } from "../view";
import { count, drinkWords, flavourWords, sentence, verdictWords, whenWords } from "../words";
import actions from "./actions.module.css";
import styles from "./coffee-entry.module.css";
import { LikeButton } from "./like-button";
import { Photo } from "./photo";
import { WantButton } from "./want-button";

export interface CoffeeEntryProps {
  coffee: Coffee;
  cafe: Cafe;
  person: Profile;
  isMine: boolean;
  /** What this person scores the café. Null while their scores are hidden. */
  score: number | null;
  /** What the page around it already says is left out: the café on its own page, the person on theirs. */
  within: "feed" | "cafe" | "person";
  /** Null for a café that is not on my map, which has no page to open. */
  cafeLink: string | null;
  children?: ReactNode;
}

/** One coffee: who, what, where and when, then the verdict, the flavours, the note and the photo. */
export function CoffeeEntry({ coffee, cafe, person, isMine, score, within, cafeLink, children }: CoffeeEntryProps) {
  const who = isMine ? "You" : person.name;
  const when = whenWords(coffee.hadAt, new Date());
  const place = cafeLink ? (
    <Link href={cafeLink} className={styles.name}>
      {cafe.name}
    </Link>
  ) : (
    <strong>{cafe.name}</strong>
  );
  const byline = (
    <Link href={isMine ? "/you" : personHref(person.username)} className={styles.name}>
      {who}
    </Link>
  );

  return (
    <article className={styles.entry}>
      <Cup flavours={evenly(coffee.flavours)} rim={coffee.verdict} detail="small" className={styles.cup} />
      <div className={styles.body}>
        <div className={styles.top}>
          <div>
            <p className={styles.title}>
              {within === "person" ? (
                <>
                  {sentence(drinkWords(coffee.drink))} at {place}
                </>
              ) : (
                <>
                  {byline} had {drinkWords(coffee.drink)}
                  {within === "feed" ? <> at {place}</> : null}
                </>
              )}
            </p>
            <p className={styles.soft}>
              {within === "feed" && cafe.address ? `${cafe.address}, ` : null}
              <time dateTime={coffee.hadAt.slice(0, 10)}>
                {within === "feed" && cafe.address ? when : sentence(when)}
              </time>
            </p>
          </div>
          {score === null || within !== "feed" ? null : <Score value={score} label={isMine ? "Your score" : "Score"} />}
        </div>
        <p className={styles.verdict}>
          <VerdictMark verdict={coffee.verdict} />
          <span>
            <span className={styles.said}>{verdictWords(coffee.verdict, isMine)}.</span>{" "}
            {sentence(flavourWords(coffee.flavours))}.
          </span>
        </p>
        {coffee.note ? <p className={styles.note}>{coffee.note}</p> : null}
        {coffee.photoUrl ? (
          <div className={styles.photo}>
            <Photo src={coffee.photoUrl} alt={`${coffee.drink} at ${cafe.name}`} />
          </div>
        ) : null}
        <div className={styles.foot}>{children}</div>
      </div>
    </article>
  );
}

interface KnownCoffeeProps {
  coffee: Coffee;
  snapshot: Snapshot;
  within: CoffeeEntryProps["within"];
  /** On its own page, where the comments are already open. */
  alone?: boolean;
}

/** A coffee from the snapshot, which can be liked and talked about. */
export function KnownCoffee({ coffee, snapshot, within, alone = false }: KnownCoffeeProps) {
  const view = viewOf(snapshot);
  const key = view.keyOf.get(coffee.cafeId) ?? coffee.cafeId;
  const cafe = view.byKey.get(key)?.cafe;
  const isMine = coffee.userId === snapshot.me.id;
  const person = isMine ? snapshot.me : snapshot.following.find(({ id }) => id === coffee.userId);
  if (!cafe || !person) return null;

  const likes = snapshot.likes.filter((like) => like.coffeeId === coffee.id);
  const comments = snapshot.comments.filter((comment) => comment.coffeeId === coffee.id).length;
  const what = `${isMine ? "your" : `${person.name}’s`} ${coffee.drink.toLowerCase()} at ${cafe.name}`;

  return (
    <CoffeeEntry
      coffee={coffee}
      cafe={cafe}
      person={person}
      isMine={isMine}
      score={scoreFor(snapshot, coffee, key)}
      within={within}
      cafeLink={cafeHref(key)}
    >
      <div className={styles.actions}>
        <LikeButton
          coffeeId={coffee.id}
          what={what}
          liked={likes.some((like) => like.userId === snapshot.me.id)}
          likes={likes.length}
        />
        {alone ? null : (
          <Link href={coffeeHref(coffee.id)} className={actions.action}>
            <CommentIcon />
            <span className="visually-hidden">
              {comments > 0 ? count(comments, "comment") : "Comment"} on {what}
            </span>
            <span aria-hidden="true">{comments > 0 ? comments : "Comment"}</span>
          </Link>
        )}
        <span className={styles.end}>
          {isMine ? (
            <Link href={`${coffeeHref(coffee.id)}/edit`} className={actions.want}>
              Edit<span className="visually-hidden"> {what}</span>
            </Link>
          ) : view.myPlaces.has(key) || within === "cafe" ? null : (
            <WantButton cafe={cafe} wanted={view.wanted.has(key)} />
          )}
        </span>
      </div>
    </CoffeeEntry>
  );
}

/** A score is for the café as it stands now, so it is left off an older coffee that ended differently. */
function scoreFor(snapshot: Snapshot, coffee: Coffee, key: string): number | null {
  const view = viewOf(snapshot);
  const stands = snapshot.rankings.some(
    (ranking) =>
      ranking.userId === coffee.userId &&
      ranking.verdict === coffee.verdict &&
      (view.keyOf.get(ranking.cafeId) ?? ranking.cafeId) === key,
  );
  return stands ? (view.scores.get(coffee.userId)?.get(key) ?? null) : null;
}
