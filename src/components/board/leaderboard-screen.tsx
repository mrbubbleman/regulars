"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toRepoError, useRepo } from "@/lib/repo";
import { MAX_CITY, type LeaderboardRow, type LeaderboardScope, type Repo, type Snapshot } from "@/lib/types";
import { focusNext } from "../people/focus-next";
import { InviteButton } from "../people/invite-button";
import { PersonRow } from "../people/person-row";
import { Page } from "../shell/page";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { LoadingRows } from "../ui/loading-rows";
import { Message } from "../ui/message";
import { Segmented } from "../ui/segmented";
import styles from "./leaderboard-screen.module.css";

export function LeaderboardScreen() {
  const params = useSearchParams();
  const [scope, setScope] = useState<LeaderboardScope>(() => (params.get("board") === "city" ? "city" : "following"));

  const choose = (next: LeaderboardScope) => {
    setScope(next);
    // Coming back from someone's page finds the same board.
    window.history.replaceState(null, "", next === "city" ? "/leaderboard?board=city" : "/leaderboard");
  };

  return (
    <Page title="Leaderboard">
      <Gate loading={<LoadingRows label="Counting cafés" />}>
        {(snapshot, repo) => (
          <>
            <div className={styles.scope}>
              <Segmented
                legend="Whose cafés to count"
                name="scope"
                options={[
                  { value: "following", label: "People you follow" },
                  { value: "city", label: snapshot.me.homeCity ?? "Your city" },
                ]}
                value={scope}
                onChange={choose}
              />
            </div>
            {scope === "city" && snapshot.me.homeCity === null ? (
              <SetCity snapshot={snapshot} repo={repo} />
            ) : (
              <Board key={scope} scope={scope} snapshot={snapshot} repo={repo} />
            )}
          </>
        )}
      </Gate>
    </Page>
  );
}

type Loaded =
  { status: "loading" } | { status: "ready"; rows: LeaderboardRow[] } | { status: "failed"; message: string };

function Board({ scope, snapshot, repo }: { scope: LeaderboardScope; snapshot: Snapshot; repo: Repo }) {
  const { revision } = useRepo();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const { me } = snapshot;

  useEffect(() => {
    let current = true;
    repo.leaderboard(scope).then(
      (rows) => {
        if (current) setLoaded({ status: "ready", rows });
      },
      (error: unknown) => {
        if (!current) return;
        // Counts that are already up are still worth reading.
        setLoaded((now) => (now.status === "ready" ? now : { status: "failed", message: toRepoError(error).message }));
      },
    );
    return () => {
      current = false;
    };
  }, [repo, scope, revision, attempt]);

  if (loaded.status === "loading") return <LoadingRows label="Counting cafés" />;
  if (loaded.status === "failed") {
    return (
      <div className={styles.trouble}>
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
  }
  const { rows } = loaded;
  const sharing = new Set(rows.filter((row, index) => rows[index - 1]?.place === row.place).map((row) => row.place));

  /** Digits in the last place, so that every cup lines up. */
  const widest = String(rows.at(-1)?.place ?? 1).length;

  return (
    <>
      <p className={styles.about}>
        {scope === "following"
          ? "How many different cafés each of you has been to."
          : `How many different cafés people in ${me.homeCity} have been to. The last day or so and cafés added by hand are left out.`}
      </p>
      {scope === "city" && me.visibility === "private" ? (
        <p className={styles.private}>Your account is private, so nobody else sees you on this board.</p>
      ) : null}
      <ol className={styles.board}>
        {rows.map(({ profile, cafes, place }) => (
          <li key={profile.id} data-me={profile.id === me.id}>
            <PersonRow
              person={profile}
              snapshot={snapshot}
              before={
                <span className={styles.place} style={{ minWidth: `${widest + 1.5}ch` }}>
                  <span aria-hidden="true">
                    {place}
                    {sharing.has(place) ? "=" : null}
                  </span>
                  <span className="visually-hidden">
                    {sharing.has(place) ? "Joint " : ""}place {place}
                  </span>
                </span>
              }
            >
              <p className={styles.count}>
                <strong>{cafes}</strong> {cafes === 1 ? "café" : "cafés"}
              </p>
            </PersonRow>
          </li>
        ))}
      </ol>
      {scope === "following" && rows.length <= 1 ? (
        <div className={styles.alone}>
          <p>Follow some people to see how your counts compare.</p>
          <div className={styles.ways}>
            <Link href="/people?find" className={button.secondary}>
              Find people
            </Link>
            <InviteButton label="Invite a friend" />
          </div>
        </div>
      ) : null}
      {scope === "city" && rows.length === 0 ? (
        <p className={styles.alone}>Nobody in {me.homeCity} is on the board yet.</p>
      ) : null}
    </>
  );
}

/** Settings has this too, but the question comes up here. */
function SetCity({ snapshot, repo }: { snapshot: Snapshot; repo: Repo }) {
  const { refresh } = useRepo();
  const [city, setCity] = useState("");
  const [save, setSave] = useState<{ status: "idle" | "saving" } | { status: "failed"; message: string }>({
    status: "idle",
  });
  const { name, username, visibility } = snapshot.me;

  async function submit() {
    if (save.status === "saving") return;
    if (city.trim() === "") {
      setSave({ status: "failed", message: "Type the name of your city first." });
      return;
    }
    setSave({ status: "saving" });
    try {
      await repo.saveProfile({ name, username, visibility, homeCity: city });
      await refresh();
      // This form gives way to the board.
      focusNext(() => document.getElementById("content"));
    } catch (error) {
      setSave({ status: "failed", message: toRepoError(error).message });
    }
  }

  return (
    <form
      className={styles.city}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h2>Which city is home?</h2>
      <p>
        You will see its board here.{" "}
        {visibility === "private"
          ? "Your account is private, so only people you approve can see your city."
          : "Your account is public, so anyone can see your city."}
      </p>
      <label htmlFor="home-city">City</label>
      <input
        id="home-city"
        autoComplete="address-level2"
        maxLength={MAX_CITY}
        value={city}
        onChange={(event) => setCity(event.target.value)}
      />
      {save.status === "failed" ? <Message text={save.message} /> : null}
      <button type="submit" className={button.primary} aria-disabled={save.status === "saving"}>
        Save city
      </button>
    </form>
  );
}
