"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { rankStep, scoresFor } from "@/lib/ranking";
import { toRepoError, useRepo } from "@/lib/repo";
import { tasteProfile } from "@/lib/taste";
import type { CafeGroup, Repo, Snapshot } from "@/lib/types";
import { Cup } from "../cup/cup";
import { BackIcon, TickIcon } from "../icons";
import { RankedList, type RankedRow } from "../profile/ranked-list";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { LoadingRows } from "../ui/loading-rows";
import { Message } from "../ui/message";
import { cafeHref, viewOf, type RankedCafe, type View } from "../view";
import { count, flavourWords, moreForScores, sentence, VERDICT_WORDS, whenWords } from "../words";
import { mostLeft, positionOf, readAnswers, withPlaced, writeAnswers, type Answer } from "./placing";
import styles from "./rank-screen.module.css";

/** Long enough to rule out the second half of a double tap, which would answer a question nobody has read. */
const READING_MS = 400;
/** Rows shown either side of the café in the result. */
const NEIGHBOURS = 2;

export function RankScreen({ cafeKey, justSaved }: { cafeKey: string; justSaved: boolean }) {
  return (
    <main className={styles.page}>
      <Gate loading={<LoadingRows label="Getting your list" rows={2} />}>
        {(snapshot, repo) => {
          const view = viewOf(snapshot);
          const placed = view.myPlaces.get(cafeKey);
          const group = view.byKey.get(cafeKey);
          if (!placed || !group) return <NotRanked name={group?.cafe.name} />;
          return (
            <Compare snapshot={snapshot} repo={repo} view={view} placed={placed} group={group} justSaved={justSaved} />
          );
        }}
      </Gate>
    </main>
  );
}

function NotRanked({ name }: { name: string | undefined }) {
  return (
    <div className={styles.nothing}>
      <h1>{name ? `${name} is not in your list` : "This café is not on your map"}</h1>
      <p>Cafés join your list when you log a coffee there.</p>
      <Link href="/map?show=been" className={button.secondary}>
        See your list
      </Link>
    </div>
  );
}

interface CompareProps {
  snapshot: Snapshot;
  repo: Repo;
  view: View;
  placed: RankedCafe;
  group: CafeGroup;
  justSaved: boolean;
}

function Compare({ snapshot, repo, view, placed, group, justSaved }: CompareProps) {
  const router = useRouter();
  const { refresh, setNotice } = useRepo();
  const params = useSearchParams();
  const [answers, setAnswers] = useState(() => readAnswers(params.get("answers")));
  const [problem, setProblem] = useState<string | null>(null);
  /** Places are saved in the order they were chosen, so a slow answer cannot undo a later one. */
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const question = useRef<HTMLHeadingElement>(null);
  const askedAt = useRef(0);
  /** Whether places have been saved that the rest of the app has not loaded yet. */
  const isAhead = useRef(false);

  // However the page is left, including the browser's own Back, the lists elsewhere catch up.
  useEffect(
    () => () => {
      if (isAhead.current) void saving.current.then(refresh);
    },
    [refresh],
  );

  const others = view.myList
    .filter((ranked) => ranked.verdict === placed.verdict && ranked.key !== placed.key)
    .map((ranked) => ranked.key);
  const step = rankStep(others, answers);
  const isDone = step.kind === "done";
  const page = cafeHref(placed.key);

  function save(position: number): Promise<boolean> {
    saving.current = saving.current.then(async () => {
      try {
        await repo.rankCafe(placed.cafeId, position);
        setProblem(null);
        return true;
      } catch (error) {
        setProblem(`Your answer was not saved. ${toRepoError(error).message}`);
        return false;
      }
    });
    return saving.current;
  }

  /** Every answer is kept as it is given, so leaving loses nothing. */
  function settle(next: Answer[]) {
    if (performance.now() - askedAt.current < READING_MS) return;
    askedAt.current = performance.now();
    isAhead.current = true;
    setAnswers(next);
    const address = new URLSearchParams(window.location.search);
    address.set("answers", writeAnswers(next));
    window.history.replaceState(null, "", `?${address}`);
    void save(positionOf(rankStep(others, next)));
    question.current?.focus();
  }

  async function leave(to: string, said: string | null) {
    await saving.current;
    await refresh();
    isAhead.current = false;
    if (said) setNotice({ kind: "done", text: said });
    router.replace(to);
  }

  // There may be nothing to compare it with, for instance from an old link.
  const isPointless = others.length === 0;
  useEffect(() => {
    if (isPointless) router.replace(page);
  }, [isPointless, router, page]);
  if (isPointless) return null;

  const saved = justSaved ? (
    <p className={styles.saved} role="status">
      <TickIcon />
      Coffee saved
    </p>
  ) : null;
  const trouble = problem ? (
    <Message text={problem}>
      <button type="button" className={button.quiet} onClick={() => void save(positionOf(step))}>
        Try again
      </button>
    </Message>
  ) : null;
  const back = (
    <button
      type="button"
      className={button.quiet}
      disabled={answers.length === 0}
      onClick={() => settle(answers.slice(0, -1))}
    >
      <BackIcon />
      Back
    </button>
  );

  if (isDone) {
    return (
      <>
        <header className={styles.top}>
          {back}
          {saved}
        </header>
        <Result snapshot={snapshot} view={view} placed={placed} position={step.position} group={group} />
        <div className={styles.bar}>
          {trouble}
          <button type="button" className={`${button.primary} ${button.wide}`} onClick={() => void leave("/", null)}>
            Done
          </button>
          <button type="button" className={`${button.quiet} ${button.wide}`} onClick={() => void leave(page, null)}>
            See {group.cafe.name}
          </button>
        </div>
      </>
    );
  }

  const against = view.byKey.get(step.against);
  if (!against) return null;
  const left = mostLeft(others, answers);
  return (
    <>
      <header className={styles.top}>
        {back}
        {saved}
        <button
          type="button"
          className={button.quiet}
          onClick={() => void leave(page, `${group.cafe.name} is in your list`)}
        >
          Skip
        </button>
      </header>
      <div className={styles.ask}>
        <h1 ref={question} tabIndex={-1}>
          Which would you rather go back to?
        </h1>
        <p>{left === 1 ? "Last question" : `${left} questions left at most`}</p>
      </div>
      {trouble}
      <div className={styles.targets}>
        <Target group={group} snapshot={snapshot} onChoose={() => settle([...answers, "better"])} />
        <Target group={against} snapshot={snapshot} onChoose={() => settle([...answers, "worse"])} />
      </div>
    </>
  );
}

interface TargetProps {
  group: CafeGroup;
  snapshot: Snapshot;
  onChoose: () => void;
}

function Target({ group, snapshot, onChoose }: TargetProps) {
  const mine = group.coffees.filter((coffee) => coffee.userId === snapshot.me.id);
  const latest = mine[0];
  return (
    <button type="button" className={styles.target} onClick={onChoose}>
      <Cup flavours={tasteProfile(mine)} rim={latest?.verdict ?? "none"} detail="large" className={styles.cup} />
      <span className={styles.choice}>
        <span className={styles.name}>{group.cafe.name}</span>
        {latest ? (
          <>
            <span>{sentence(flavourWords(latest.flavours))}</span>
            <span className={styles.when}>
              {latest.drink}, {whenWords(latest.hadAt, new Date())}
            </span>
          </>
        ) : null}
      </span>
    </button>
  );
}

interface ResultProps {
  snapshot: Snapshot;
  view: View;
  placed: RankedCafe;
  position: number;
  group: CafeGroup;
}

function Result({ snapshot, view, placed, position, group }: ResultProps) {
  const { me } = snapshot;
  const heading = useRef<HTMLHeadingElement>(null);

  // The question that had the focus is gone, and this is its answer.
  useEffect(() => heading.current?.focus(), []);

  const list = withPlaced(view.myList, placed, position);
  const at = list.findIndex((ranked) => ranked.key === placed.key);
  const start = Math.max(0, Math.min(at - NEIGHBOURS, list.length - NEIGHBOURS * 2 - 1));

  // Worked out from the new order, so the score is right before the save has come back.
  const positions = { back: 0, fine: 0, once: 0 };
  const scores = scoresFor(
    list.map(({ cafeId, verdict }) => ({ userId: me.id, cafeId, verdict, position: positions[verdict]++ })),
    me.id,
  );
  const rows = list.slice(start, start + NEIGHBOURS * 2 + 1).flatMap((ranked): RankedRow[] => {
    const other = view.byKey.get(ranked.key);
    if (!other) return [];
    return [
      {
        ...ranked,
        name: other.cafe.name,
        address: other.cafe.address,
        flavours: tasteProfile(other.coffees.filter((coffee) => coffee.userId === me.id)),
        score: scores?.get(ranked.cafeId) ?? null,
        href: null,
        isCurrent: ranked.key === placed.key,
      },
    ];
  });
  const locked = moreForScores(list.length, { isMe: true });

  return (
    <div className={styles.result}>
      <h1 ref={heading} tabIndex={-1}>
        {group.cafe.name} is number {at + 1} of your {count(list.length, "café")}
      </h1>
      {locked ? <p>{locked}</p> : null}
      <RankedList rows={rows} words={(verdict) => VERDICT_WORDS[verdict]} />
    </div>
  );
}
