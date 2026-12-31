"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toRepoError, useRepo } from "@/lib/repo";
import { tasteProfile } from "@/lib/taste";
import { INVITE_DAYS, type InvitePreview, type Repo, type Snapshot } from "@/lib/types";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { Message } from "../ui/message";
import styles from "./account.module.css";
import { NameCup } from "./name-cup";
import { Welcome } from "./welcome";

/** Seen once someone has an account. Until then AccountGate stands here and says that a friend invited them. */
export function JoinScreen({ code }: { code: string }) {
  return (
    <Gate loading={<Looking />}>{(snapshot, repo) => <Invite code={code} snapshot={snapshot} repo={repo} />}</Gate>
  );
}

function Looking() {
  return (
    <Welcome cup={<NameCup name="" />}>
      <h1>A friend invited you</h1>
      <p role="status">Finding out who</p>
    </Welcome>
  );
}

type Preview = { status: "looking" } | { status: "failed"; message: string } | InvitePreview;

function Invite({ code, snapshot, repo }: { code: string; snapshot: Snapshot; repo: Repo }) {
  const [preview, setPreview] = useState<Preview>({ status: "looking" });
  const [attempt, setAttempt] = useState(0);
  const { me, coffees } = snapshot;
  const palate = useMemo(() => tasteProfile(coffees.filter(({ userId }) => userId === me.id)), [coffees, me.id]);

  useEffect(() => {
    let current = true;
    repo.previewInvite(code).then(
      (found) => {
        if (current) setPreview(found);
      },
      (error: unknown) => {
        if (current) setPreview({ status: "failed", message: toRepoError(error).message });
      },
    );
    return () => {
      current = false;
    };
  }, [repo, code, attempt]);

  const mine = <NameCup name={me.name} palate={palate} />;

  switch (preview.status) {
    case "looking":
      return <Looking />;
    case "failed":
      return (
        <Welcome cup={<NameCup name="" />}>
          <h1>A friend invited you</h1>
          <Message text={preview.message}>
            <button
              type="button"
              className={button.quiet}
              onClick={() => {
                setPreview({ status: "looking" });
                setAttempt((count) => count + 1);
              }}
            >
              Try again
            </button>
          </Message>
          <Link href="/" className={button.quiet}>
            Go to the feed
          </Link>
        </Welcome>
      );
    case "invalid":
      return (
        <Welcome cup={mine}>
          <h1>This invite does not work</h1>
          <p>
            It may be more than {INVITE_DAYS} days old, or part of the link may be missing. Ask your friend for a new
            one.
          </p>
          <Link href="/" className={button.primary}>
            Go to the feed
          </Link>
        </Welcome>
      );
    case "own":
      return (
        <Welcome cup={mine}>
          <h1>This is your own invite</h1>
          <p>Send the link to a friend. When they accept, you follow each other.</p>
          <Link href="/people" className={button.primary}>
            Go to People
          </Link>
        </Welcome>
      );
    case "already-following": {
      const name = preview.inviterName;
      // Names are all an invite gives away. Two people with one name only means the offer is made once too often.
      const isMutual = snapshot.followers.some((person) => person.name === name);
      return (
        <Welcome
          cup={
            <>
              <NameCup name={name} />
              {mine}
            </>
          }
        >
          <h1>You already follow {name}</h1>
          {isMutual ? (
            <>
              <p>They follow you too, so there is nothing left to accept.</p>
              <Link href="/" className={button.primary}>
                Go to the feed
              </Link>
            </>
          ) : (
            <>
              <p>They do not follow you yet. Accept, and they see everything you log.</p>
              <Accept code={code} name={name} repo={repo} label="Accept" done={`${name} now follows you`} />
            </>
          )}
        </Welcome>
      );
    }
    case "valid": {
      const name = preview.inviterName;
      return (
        <Welcome
          cup={
            <>
              <NameCup name={name} />
              {mine}
            </>
          }
        >
          <h1>{name} invited you</h1>
          <p>
            Accept, and you follow each other. You each see everything the other logs: cafés, notes and photos, and
            places added by hand.
          </p>
          <Accept
            code={code}
            name={name}
            repo={repo}
            label="Follow each other"
            done={`You and ${name} follow each other`}
          />
        </Welcome>
      );
    }
  }
}

interface AcceptProps {
  code: string;
  name: string;
  repo: Repo;
  label: string;
  done: string;
}

function Accept({ code, name, repo, label, done }: AcceptProps) {
  const router = useRouter();
  const { refresh, setNotice } = useRepo();
  const [accept, setAccept] = useState<{ status: "idle" | "busy" } | { status: "failed"; message: string }>({
    status: "idle",
  });

  async function submit() {
    if (accept.status === "busy") return;
    setAccept({ status: "busy" });
    try {
      await repo.acceptInvite(code);
      await refresh();
      setNotice({ kind: "done", text: done });
      // Replaced, so Back does not return to an invite that has been used.
      router.replace("/");
    } catch (error) {
      setAccept({ status: "failed", message: toRepoError(error).message });
    }
  }

  return (
    <div className={styles.others}>
      {accept.status === "failed" ? <Message text={accept.message} /> : null}
      <button
        type="button"
        className={button.primary}
        aria-disabled={accept.status === "busy"}
        onClick={() => void submit()}
      >
        {accept.status === "busy" ? `Following ${name}` : label}
      </button>
      <Link href="/" className={button.quiet}>
        Not now
      </Link>
    </div>
  );
}
