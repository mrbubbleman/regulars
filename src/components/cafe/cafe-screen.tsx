"use client";

import Link from "next/link";
import { useEffect } from "react";
import { cafeScores } from "@/lib/ranking";
import { useRepo } from "@/lib/repo";
import { tasteProfile } from "@/lib/taste";
import type { CafeGroup, Snapshot, Verdict } from "@/lib/types";
import { KnownCoffee } from "../coffee/coffee-entry";
import { Photo } from "../coffee/photo";
import { WantButton } from "../coffee/want-button";
import { Cup } from "../cup/cup";
import { DirectionsIcon, VerdictMark } from "../icons";
import { BackLink } from "../shell/back-link";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { LoadingRows } from "../ui/loading-rows";
import { Score } from "../ui/score";
import { logHref, personHref, viewOf, type View } from "../view";
import { count, moreForScores, verdictWords } from "../words";
import styles from "./cafe-screen.module.css";

export function CafeScreen({ cafeKey, justSaved }: { cafeKey: string; justSaved: boolean }) {
  const { setNotice } = useRepo();

  useEffect(() => {
    if (!justSaved) return;
    setNotice({ kind: "done", text: "Coffee saved" });
    window.history.replaceState(null, "", window.location.pathname);
  }, [justSaved, setNotice]);

  return (
    <main id="content" className={styles.page}>
      <BackLink fallback="/map" />
      <Gate loading={<LoadingRows label="Getting this café" />}>
        {(snapshot) => {
          const group = viewOf(snapshot).byKey.get(cafeKey);
          return group ? <Known group={group} snapshot={snapshot} /> : <Unknown />;
        }}
      </Gate>
    </main>
  );
}

function Unknown() {
  return (
    <div className={styles.unknown}>
      <h1>This café is not on your map</h1>
      <p>You see a café once you or someone you follow has logged a coffee there, or when you want to try it.</p>
      <Link href="/map" className={button.secondary}>
        Go to the map
      </Link>
    </div>
  );
}

function directionsTo({ lat, lng }: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: `${lat},${lng}` })}`;
}

function Known({ group, snapshot }: { group: CafeGroup; snapshot: Snapshot }) {
  const { key, cafe, coffees } = group;
  const view = viewOf(snapshot);
  const hasBeen = view.myPlaces.has(key);
  const photos = coffees.flatMap(({ id, photoUrl, drink }) => (photoUrl ? [{ id, photoUrl, drink }] : []));

  return (
    <>
      <header className={styles.header}>
        <div>
          <h1>{cafe.name}</h1>
          {cafe.address ? <p>{cafe.address}</p> : null}
        </div>
        <Cup
          flavours={tasteProfile(coffees)}
          rim={view.myPlaces.get(key)?.verdict ?? "none"}
          detail="large"
          className={styles.cup}
        />
      </header>
      <div className={styles.buttons}>
        <Link href={logHref(key)} className={`${button.primary} ${styles.logWide}`}>
          Log a coffee here
        </Link>
        {hasBeen ? null : <WantButton cafe={cafe} wanted={view.wanted.has(key)} look="boxed" />}
        <a href={directionsTo(cafe)} target="_blank" rel="noreferrer" className={button.secondary}>
          <DirectionsIcon />
          Directions<span className="visually-hidden"> on Google Maps, in a new tab</span>
        </a>
      </div>
      <Scores group={group} snapshot={snapshot} view={view} />
      <div className={styles.columns}>
        <Verdicts group={group} snapshot={snapshot} view={view} />
        <section aria-labelledby="coffees">
          <h2 id="coffees">Coffees here</h2>
          {photos.length > 1 ? (
            <ul className={styles.photos} aria-label="Photos">
              {photos.map(({ id, photoUrl, drink }) => (
                <li key={id}>
                  <Photo src={photoUrl} alt={`${drink} at ${cafe.name}`} />
                </li>
              ))}
            </ul>
          ) : null}
          {coffees.length > 0 ? (
            <ol className={styles.coffees}>
              {coffees.map((coffee) => (
                <li key={coffee.id}>
                  <KnownCoffee coffee={coffee} snapshot={snapshot} within="cafe" />
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.soft}>Nobody you follow has logged one here yet.</p>
          )}
        </section>
      </div>
      <div className={styles.bar} data-bottom-bar="">
        <Link href={logHref(key)} className={`${button.primary} ${button.wide}`}>
          Log a coffee here
        </Link>
      </div>
    </>
  );
}

interface PartProps {
  group: CafeGroup;
  snapshot: Snapshot;
  view: View;
}

function Scores({ group, snapshot, view }: PartProps) {
  const { mine, following, predicted } = cafeScores(snapshot, group.key);
  const place = view.myPlaces.get(group.key);
  const others = new Set(group.coffees.map(({ userId }) => userId).filter((id) => id !== snapshot.me.id)).size;
  const people = (number: number) => count(number, "person", "people");
  const noScores = others === 0 ? "None of them has been" : "They have not ranked enough cafés";

  const figures = [
    {
      name: "You",
      score: mine,
      why: place
        ? (moreForScores(view.myList.length, { isMe: true }) ?? `Number ${place.place} of your ${view.myList.length}`)
        : "You have not been",
    },
    {
      name: "People you follow",
      score: following?.score ?? null,
      why: following ? `Average of ${people(following.people)}` : noScores,
    },
    {
      name: "Predicted for you",
      score: predicted?.score ?? null,
      why: predicted
        ? `From ${people(predicted.people)}, by match`
        : others === 0
          ? "Needs someone you follow to go"
          : "Needs a match with someone who scored it",
    },
  ];
  return (
    <>
      <dl className={styles.scores}>
        {figures.map(({ name, score, why }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {score === null ? <span className={styles.missing}>No score</span> : <Score value={score} />}
              <span className={styles.why}>{why}</span>
            </dd>
          </div>
        ))}
      </dl>
      {place && view.myList.some((other) => other.verdict === place.verdict && other.key !== place.key) ? (
        <p className={styles.compare}>
          <Link href={`/rank/${encodeURIComponent(group.key)}`}>Compare it with your other cafés</Link>
        </p>
      ) : null}
    </>
  );
}

function Verdicts({ group, snapshot, view }: PartProps) {
  const { me } = snapshot;
  const latest = new Map<string, Verdict>();
  const visits = new Map<string, number>();
  for (const { userId, verdict } of group.coffees) {
    if (!latest.has(userId)) latest.set(userId, verdict);
    visits.set(userId, (visits.get(userId) ?? 0) + 1);
  }
  const regulars = new Set(group.regulars.map(({ id }) => id));
  const rows = [me, ...view.closeness.map(({ person }) => person)].flatMap((person) => {
    const verdict = latest.get(person.id);
    return verdict ? [{ person, verdict }] : [];
  });
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="verdicts">
      <h2 id="verdicts">Who has been</h2>
      <ul className={styles.verdicts}>
        {rows.map(({ person, verdict }) => {
          const isMe = person.id === me.id;
          const score = view.scores.get(person.id)?.get(group.key);
          const times = count(visits.get(person.id) ?? 0, "coffee");
          return (
            <li key={person.id}>
              <VerdictMark verdict={verdict} />
              <div>
                <Link href={isMe ? "/you" : personHref(person.username)}>{isMe ? "You" : person.name}</Link>
                <p>{verdictWords(verdict, isMe)}</p>
                <p className={styles.soft}>{regulars.has(person.id) ? `A regular, with ${times}` : times}</p>
              </div>
              {score === undefined ? null : <Score value={score} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
