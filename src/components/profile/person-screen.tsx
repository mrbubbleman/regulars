"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toRepoError, useRepo } from "@/lib/repo";
import { cafeKey, tasteMatch, weeklyStreak } from "@/lib/taste";
import type { ProfilePage, Repo, Snapshot } from "@/lib/types";
import { answerChange, unblockChange } from "../changes";
import { FollowButton, relationTo } from "../people/follow-button";
import { focusNext } from "../people/focus-next";
import { PersonMenu } from "../people/person-menu";
import { useConfirmed } from "../people/use-confirmed";
import { BackLink } from "../shell/back-link";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { Message } from "../ui/message";
import { viewOf } from "../view";
import { firstName, isDayOnly, matchWords, zoneFor } from "../words";
import { LoadingProfile } from "./loading-profile";
import { ProfileFacts } from "./profile-facts";
import { ProfileHead } from "./profile-head";
import { ProfileLists } from "./profile-lists";
import styles from "./profile.module.css";

export function PersonScreen({ username }: { username: string }) {
  const { state } = useRepo();
  return (
    <main id="content" tabIndex={-1} className={styles.page}>
      <BackLink fallback="/people" />
      {state.status === "ready" ? null : <h1 className="visually-hidden">@{username}</h1>}
      <Gate loading={<LoadingProfile label="Getting this page" />}>
        {(snapshot, repo) => <Person key={username} username={username} snapshot={snapshot} repo={repo} />}
      </Gate>
    </main>
  );
}

type Loaded =
  | { status: "loading" }
  | { status: "ready"; page: ProfilePage }
  | { status: "nobody"; at: number }
  | { status: "failed"; message: string };

const focusPage = () => focusNext(() => document.getElementById("content"));

function Person({ username, snapshot, repo }: { username: string; snapshot: Snapshot; repo: Repo }) {
  const { revision } = useRepo();
  const confirmed = useConfirmed();
  /** The revision an unblock was pressed at. Until the next one, "nobody" is the answer from before it. */
  const [unblockedAt, setUnblockedAt] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Again after every change, because following someone decides what their page shows.
  useEffect(() => {
    let current = true;
    repo.loadProfile(username).then(
      (page) => {
        if (current) setLoaded(page ? { status: "ready", page } : { status: "nobody", at: revision });
      },
      (error: unknown) => {
        if (!current) return;
        // A page that is already up is still worth reading.
        setLoaded((now) => (now.status === "ready" ? now : { status: "failed", message: toRepoError(error).message }));
      },
    );
    return () => {
      current = false;
    };
  }, [repo, username, revision, attempt]);

  const blocked = snapshot.blocked.find((person) => person.username === username);
  if (blocked) {
    return (
      <div className={styles.none}>
        <h1>You blocked {blocked.name}</h1>
        <p>
          You cannot see each other’s coffees, and they cannot follow you. Unblocking does not bring back who followed
          whom.
        </p>
        <button
          type="button"
          className={button.secondary}
          onClick={() => {
            setUnblockedAt(revision);
            confirmed(unblockChange(blocked), `Unblocked ${blocked.name}`);
            focusPage();
          }}
        >
          Unblock
        </button>
      </div>
    );
  }
  switch (loaded.status) {
    case "loading":
      return <LoadingProfile label="Getting this page" />;
    case "nobody":
      if (loaded.at !== revision || unblockedAt === revision) return <LoadingProfile label="Getting this page" />;
      return (
        <div className={styles.none}>
          <h1>Nobody here</h1>
          <p>There is no one called @{username}. They may have changed their username.</p>
          <Link href="/people?find" className={button.secondary}>
            Find people
          </Link>
        </div>
      );
    case "failed":
      return (
        <div className={styles.none}>
          <h1>This page did not load</h1>
          <Message text={loaded.message}>
            <button
              type="button"
              className={button.quiet}
              onClick={() => {
                setLoaded({ status: "loading" });
                setAttempt((number) => number + 1);
              }}
            >
              Try again
            </button>
          </Message>
        </div>
      );
    case "ready":
      return <Shown page={loaded.page} snapshot={snapshot} />;
  }
}

function Shown({ page, snapshot }: { page: ProfilePage; snapshot: Snapshot }) {
  const confirmed = useConfirmed();
  const { profile, content } = page;
  const isMe = profile.id === snapshot.me.id;
  const relation = relationTo(snapshot, profile.id);
  const isAsking = snapshot.requests.some(({ id }) => id === profile.id);
  const followsMe = snapshot.followers.some(({ id }) => id === profile.id);
  const coffees = content.kind === "visible" ? content.coffees : [];
  const visited = content.kind === "visible" ? new Set(content.rankings.map(({ cafeId }) => cafeId)).size : 0;

  return (
    <>
      <ProfileHead
        person={profile}
        coffees={coffees}
        counts={[
          ...(content.kind === "visible" ? [{ number: visited, label: visited === 1 ? "café" : "cafés" }] : []),
          { number: page.followers, label: page.followers === 1 ? "follower" : "followers" },
          { number: page.following, label: "following" },
        ]}
        corner={isMe ? null : <PersonMenu person={profile} snapshot={snapshot} onGone={focusPage} />}
      >
        <div className={styles.follow}>
          <FollowButton person={profile} snapshot={snapshot} />
          {followsMe ? <p className={styles.soft}>Follows you</p> : null}
        </div>
      </ProfileHead>
      {isAsking ? (
        <div className={styles.asking}>
          <p>{firstName(profile)} wants to follow you.</p>
          <div>
            <button
              type="button"
              className={`${button.secondary} ${button.compact}`}
              onClick={() => {
                confirmed(answerChange(profile, true), `Accepted. ${profile.name} follows you now`);
                focusPage();
              }}
            >
              Accept
            </button>
            <button
              type="button"
              className={`${button.quiet} ${button.compact}`}
              onClick={() => {
                confirmed(answerChange(profile, false), `Declined ${profile.name}’s request`);
                focusPage();
              }}
            >
              Decline
            </button>
          </div>
        </div>
      ) : null}
      {content.kind === "hidden" ? (
        <div className={styles.none}>
          <h2>This account is private</h2>
          <p>
            {relation === "requested"
              ? `${firstName(profile)} has your request. Their coffees show here if they accept it.`
              : `Follow ${firstName(profile)} to ask. Their coffees show here if they accept.`}
          </p>
        </div>
      ) : (
        <Visible page={page} content={content} snapshot={snapshot} />
      )}
    </>
  );
}

interface VisibleProps {
  page: ProfilePage;
  content: Extract<ProfilePage["content"], { kind: "visible" }>;
  snapshot: Snapshot;
}

function Visible({ page, content, snapshot }: VisibleProps) {
  const { profile } = page;
  const { coffees, cafes, rankings } = content;
  const view = viewOf(snapshot);
  const isMe = profile.id === snapshot.me.id;
  const name = firstName(profile);
  const mine = snapshot.coffees.filter((coffee) => coffee.userId === snapshot.me.id);
  const keyOf = new Map([...view.keyOf, ...cafes.map((cafe) => [cafe.id, cafeKey(cafe)] as const)]);
  const match = tasteMatch(mine, coffees, keyOf);
  const streak = weeklyStreak(coffees, new Date(), zoneFor(coffees));
  const isPublicView = coffees.length > 0 && coffees.every(({ hadAt }) => isDayOnly(hadAt));

  return (
    <>
      <ProfileFacts
        match={
          isMe || coffees.length === 0
            ? null
            : {
                percent: match.percent,
                reason: matchWords(
                  match,
                  { mine: mine.length, theirs: coffees.length },
                  name,
                  (key) => view.byKey.get(key)?.cafe.name,
                ),
              }
        }
        streak={streak}
      />
      {isPublicView ? (
        <p className={styles.soft}>This page is a day or two behind, and leaves out cafés {name} added by hand.</p>
      ) : null}
      {coffees.length > 0 ? (
        <ProfileLists person={profile} cafes={cafes} coffees={coffees} rankings={rankings} snapshot={snapshot} />
      ) : (
        <div className={styles.none}>
          <h2>No coffees yet</h2>
          <p>{isMe ? "Log one and it shows here." : `${name} has not logged a coffee you can see.`}</p>
        </div>
      )}
    </>
  );
}
