"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toRepoError } from "@/lib/repo";
import { MAX_NAME, type PersonResult, type Profile, type Repo, type Snapshot } from "@/lib/types";
import { answerChange } from "../changes";
import { SearchIcon } from "../icons";
import { Page } from "../shell/page";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { LoadingRows } from "../ui/loading-rows";
import { Message } from "../ui/message";
import { viewOf } from "../view";
import { count, firstName, matchWords } from "../words";
import { focusNext } from "./focus-next";
import { FollowButton } from "./follow-button";
import { InviteButton } from "./invite-button";
import styles from "./people-screen.module.css";
import { PersonMenu } from "./person-menu";
import { PersonRow } from "./person-row";
import { useConfirmed } from "./use-confirmed";

const SEARCH_FROM = 2;
const PAUSE_MS = 250;

export function PeopleScreen({ startInSearch }: { startInSearch: boolean }) {
  const params = useSearchParams();
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const wanted = query.trim().replace(/^@/, "");
  const isSearching = [...wanted].length >= SEARCH_FROM;

  // In the address, so coming back from someone's page finds the same results.
  useEffect(() => {
    const timer = setTimeout(() => {
      const address = new URLSearchParams(window.location.search);
      if ((address.get("q") ?? "") === wanted) return;
      if (wanted) address.set("q", wanted);
      else address.delete("q");
      const search = address.size > 0 ? `?${address}` : "";
      window.history.replaceState(null, "", `${window.location.pathname}${search}`);
    }, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [wanted]);

  return (
    <Page title="People" back="/you" action={<InviteButton label="Invite a friend" />}>
      <div className={styles.search}>
        <SearchIcon />
        <label htmlFor="find-people" className="visually-hidden">
          Find people by name or username
        </label>
        <input
          id="find-people"
          type="search"
          enterKeyHint="search"
          maxLength={MAX_NAME}
          autoFocus={startInSearch}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Name or username"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <Gate loading={<LoadingRows label="Getting the people you know" />}>
        {(snapshot, repo) =>
          isSearching ? <Results query={wanted} snapshot={snapshot} repo={repo} /> : <Circle snapshot={snapshot} />
        }
      </Gate>
    </Page>
  );
}

interface Answer {
  query: string;
  result: { status: "found"; people: PersonResult[] } | { status: "failed"; message: string };
}

function Results({ query, snapshot, repo }: { query: string; snapshot: Snapshot; repo: Repo }) {
  /** The last answer stays up while the next one is on its way, so the list does not blink at every letter. */
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const isSearching = answer?.query !== query;

  useEffect(() => {
    let current = true;
    const settle = (result: Answer["result"]) => {
      if (current) setAnswer({ query, result });
    };
    const timer = setTimeout(() => {
      repo.searchPeople(query).then(
        (people) => settle({ status: "found", people }),
        (error: unknown) => settle({ status: "failed", message: toRepoError(error).message }),
      );
    }, PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, repo, attempt]);

  if (!answer || (isSearching && answer.result.status === "failed")) return <LoadingRows label="Searching" rows={3} />;
  if (answer.result.status === "failed") {
    return (
      <div className={styles.trouble}>
        <Message text={answer.result.message}>
          <button
            type="button"
            className={button.quiet}
            onClick={() => {
              setAnswer(null);
              setAttempt((number) => number + 1);
            }}
          >
            Search again
          </button>
        </Message>
      </div>
    );
  }
  const { people } = answer.result;
  const asking = new Set(snapshot.requests.map(({ id }) => id));
  const followers = new Set(snapshot.followers.map(({ id }) => id));
  return (
    <div aria-busy={isSearching}>
      <p role="status" className={people.length > 0 ? "visually-hidden" : styles.nobody}>
        {people.length > 0
          ? `${count(people.length, "person", "people")} found`
          : `Nobody here is called “${answer.query}”. Check the spelling, or send them an invite.`}
      </p>
      <ul className={styles.list} aria-label="People found">
        {people.map(({ profile }) => (
          <li key={profile.id}>
            <PersonRow
              person={profile}
              snapshot={snapshot}
              detail={
                asking.has(profile.id)
                  ? "Wants to follow you"
                  : followers.has(profile.id)
                    ? "Follows you"
                    : profile.homeCity
              }
            >
              <FollowButton person={profile} snapshot={snapshot} />
            </PersonRow>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Circle({ snapshot }: { snapshot: Snapshot }) {
  const confirmed = useConfirmed();
  const view = viewOf(snapshot);
  const coffeesBy = (id: string) => snapshot.coffees.filter((coffee) => coffee.userId === id).length;
  const mine = coffeesBy(snapshot.me.id);

  const answer = (person: Profile, accept: boolean) => {
    confirmed(
      answerChange(person, accept),
      accept ? `Accepted. ${person.name} follows you now` : `Declined ${person.name}’s request`,
    );
    // The row goes, and the whole section with the last of them.
    focusNext(() => document.getElementById("requests") ?? document.getElementById("followers"));
  };

  return (
    <>
      {snapshot.requests.length > 0 ? (
        <Section id="requests" title="Waiting for your answer" number={snapshot.requests.length}>
          {snapshot.requests.map((person) => (
            <li key={person.id}>
              <PersonRow person={person} snapshot={snapshot} detail="Wants to follow you" />
              <div className={styles.answers}>
                <button
                  type="button"
                  className={`${button.primary} ${button.compact}`}
                  onClick={() => answer(person, true)}
                >
                  Accept<span className="visually-hidden"> {person.name}</span>
                </button>
                <button
                  type="button"
                  className={`${button.quiet} ${button.compact}`}
                  onClick={() => answer(person, false)}
                >
                  Decline<span className="visually-hidden"> {person.name}</span>
                </button>
              </div>
            </li>
          ))}
        </Section>
      ) : null}
      {snapshot.requested.length > 0 ? (
        <Section id="requested" title="You asked to follow">
          {snapshot.requested.map((person) => (
            <li key={person.id}>
              <PersonRow person={person} snapshot={snapshot}>
                <FollowButton person={person} snapshot={snapshot} />
              </PersonRow>
            </li>
          ))}
        </Section>
      ) : null}
      <Section id="following" title="Following" number={snapshot.following.length}>
        {view.closeness.map(({ person, match }) => (
          <li key={person.id}>
            <PersonRow
              person={person}
              snapshot={snapshot}
              detail={matchWords(
                match,
                { mine, theirs: coffeesBy(person.id) },
                firstName(person),
                (key) => view.byKey.get(key)?.cafe.name,
              )}
            >
              {match.percent === null ? null : (
                <p className={styles.match}>
                  <strong>{match.percent}%</strong> match
                </p>
              )}
            </PersonRow>
          </li>
        ))}
        {snapshot.following.length === 0 ? (
          <li className={styles.nobody}>You are not following anyone yet. Search for a friend, or invite one.</li>
        ) : null}
      </Section>
      <Section id="followers" title="Followers" number={snapshot.followers.length}>
        {snapshot.followers.map((person) => (
          <li key={person.id}>
            <PersonRow person={person} snapshot={snapshot}>
              <FollowBack person={person} snapshot={snapshot} />
              <PersonMenu
                person={person}
                snapshot={snapshot}
                onGone={() => focusNext(() => document.getElementById("followers"))}
              />
            </PersonRow>
          </li>
        ))}
        {snapshot.followers.length === 0 ? <li className={styles.nobody}>Nobody follows you yet.</li> : null}
      </Section>
    </>
  );
}

/** People I already follow are listed above, so only the others need a button here. */
function FollowBack({ person, snapshot }: { person: Profile; snapshot: Snapshot }) {
  const isFollowed = snapshot.following.some(({ id }) => id === person.id);
  return isFollowed ? null : <FollowButton person={person} snapshot={snapshot} />;
}

interface SectionProps {
  id: string;
  title: string;
  number?: number;
  children: ReactNode;
}

function Section({ id, title, number, children }: SectionProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  // The list arrives after the page does, so the browser has already given up on the address's #part.
  useEffect(() => {
    if (window.location.hash === `#${id}`) heading.current?.scrollIntoView();
  }, [id]);

  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} ref={heading}>
        {title}
        {number === undefined ? null : <span className={styles.number}> {number}</span>}
      </h2>
      <ul className={styles.list}>{children}</ul>
    </section>
  );
}
