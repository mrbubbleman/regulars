"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { DraftStore } from "@/lib/draft";
import { toRepoError, useRepo } from "@/lib/repo";
import type { Auth, DemoRepository, Profile, Repo, Snapshot } from "@/lib/types";
import { unblockChange } from "../changes";
import { PersonCup } from "../people/person-cup";
import { Page } from "../shell/page";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { LoadingRows } from "../ui/loading-rows";
import { Message } from "../ui/message";
import styles from "./account.module.css";
import { ConfirmDialog } from "./confirm-dialog";
import { DeleteAccount } from "./delete-account";
import { ProfileForm } from "./profile-form";

export function SettingsScreen() {
  return (
    <Page title="Settings" back="/you">
      <Gate loading={<LoadingRows label="Getting your settings" rows={3} />}>
        {(snapshot, repo) => <Settings snapshot={snapshot} repo={repo} />}
      </Gate>
    </Page>
  );
}

function Settings({ snapshot, repo }: { snapshot: Snapshot; repo: Repo }) {
  const { auth, demo, refresh, setNotice } = useRepo();
  const { me } = snapshot;
  return (
    <>
      <Section title="Profile">
        <ProfileForm
          key={me.id}
          start={me}
          submit="Save profile"
          submitting="Saving your profile"
          usernameHint="If you change it, links to your page stop working."
          onSave={async (text) => {
            await repo.saveProfile({ ...text, visibility: me.visibility });
            await refresh();
            setNotice({ kind: "done", text: "Profile saved" });
          }}
        />
      </Section>
      <Section title="Who can see your coffees">
        <Visibility me={me} hasRequests={snapshot.requests.length > 0} repo={repo} />
      </Section>
      <Section title="Blocked people">
        <Blocked snapshot={snapshot} />
      </Section>
      <Section title="Your data">
        <Export repo={repo} />
      </Section>
      {demo ? (
        <Section title="Demo">
          <Demo demo={demo} me={snapshot.me} />
        </Section>
      ) : null}
      <Section title="Account">
        {auth ? <SignOut auth={auth} /> : null}
        <DeleteAccount me={me} repo={repo} />
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <div className={styles.body}>{children}</div>
    </section>
  );
}

function Visibility({ me, hasRequests, repo }: { me: Profile; hasRequests: boolean; repo: Repo }) {
  const { refresh, setNotice } = useRepo();
  const [isAsking, setIsAsking] = useState(false);
  const isPrivate = me.visibility === "private";

  async function change() {
    const { name, username, homeCity } = me;
    await repo.saveProfile({ name, username, homeCity, visibility: isPrivate ? "public" : "private" });
    await refresh();
    setIsAsking(false);
    setNotice({ kind: "done", text: isPrivate ? "Your account is public" : "Your account is private" });
  }

  return (
    <>
      <p>
        <strong>Your account is {me.visibility}.</strong>{" "}
        {isPrivate
          ? "People you approved or invited see everything you log. Everyone else can find only your name and username."
          : "People you approved or invited see everything you log. Anyone else signed in sees your cafés, coffees, notes and photos a day or two late, without times or cafés you added by hand."}
      </p>
      <button type="button" className={button.secondary} onClick={() => setIsAsking(true)}>
        {isPrivate ? "Make my account public" : "Make my account private"}
      </button>
      {isAsking && isPrivate ? (
        <ConfirmDialog
          title="Make your account public?"
          confirm="Make it public"
          confirming="Making it public"
          cancel="Keep it private"
          onConfirm={change}
          onClose={() => setIsAsking(false)}
        >
          <p>
            Anyone signed in can see your cafés, coffees, notes and photos, a day or two late and without times. Cafés
            you added by hand stay hidden.
          </p>
          <p>
            Anyone can follow you without asking{me.homeCity ? `, and you join the ${me.homeCity} leaderboard` : ""}.
            {hasRequests ? " Requests you already have still need your answer." : ""}
          </p>
        </ConfirmDialog>
      ) : null}
      {isAsking && !isPrivate ? (
        <ConfirmDialog
          title="Make your account private?"
          confirm="Make it private"
          confirming="Making it private"
          cancel="Keep it public"
          onConfirm={change}
          onClose={() => setIsAsking(false)}
        >
          <p>
            People who followed you without asking become requests. People you approved or invited still see everything.
          </p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function Blocked({ snapshot }: { snapshot: Snapshot }) {
  const { act } = useRepo();
  if (snapshot.blocked.length === 0) {
    return <p className={styles.soft}>You have not blocked anyone. You can block someone from their page.</p>;
  }
  return (
    <>
      <p className={styles.soft}>Unblocking someone does not make you follow each other again.</p>
      <ul className={styles.people}>
        {snapshot.blocked.map((person) => (
          <li key={person.id}>
            <PersonCup person={person} snapshot={snapshot} />
            <div>
              <p className={styles.name}>{person.name}</p>
              <p className={styles.soft}>@{person.username}</p>
            </div>
            <button
              type="button"
              className={`${button.secondary} ${button.compact}`}
              onClick={() => void act(unblockChange(person))}
            >
              Unblock<span className="visually-hidden"> {person.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Export({ repo }: { repo: Repo }) {
  const { setNotice } = useRepo();
  const [state, setState] = useState<{ status: "idle" | "busy" } | { status: "failed"; message: string }>({
    status: "idle",
  });

  async function download() {
    if (state.status === "busy") return;
    setState({ status: "busy" });
    try {
      const data = await repo.exportData();
      saveFile(`regulars-${data.exportedAt.slice(0, 10)}.json`, JSON.stringify(data, null, 2));
      setState({ status: "idle" });
      setNotice({ kind: "done", text: "Your data is downloaded" });
    } catch (error) {
      setState({ status: "failed", message: toRepoError(error).message });
    }
  }

  return (
    <>
      <p>
        One file with your profile, coffees, rankings, Want to try list, comments, and who you follow and who follows
        you.{" "}
        {repo.mode === "live"
          ? "Photos are links that last a day, so save the ones you want to keep."
          : "In the demo, photos are inside the file."}
      </p>
      {state.status === "failed" ? <Message text={state.message} /> : null}
      <button
        type="button"
        className={button.secondary}
        aria-disabled={state.status === "busy"}
        onClick={() => void download()}
      >
        {state.status === "busy" ? "Gathering your data" : "Download my data"}
      </button>
    </>
  );
}

/** Long enough for a slow phone to start on the file before the address stops working. */
const RELEASE_MS = 60_000;

function saveFile(name: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), RELEASE_MS);
}

function Demo({ demo, me }: { demo: DemoRepository; me: Profile }) {
  const { refresh, setNotice } = useRepo();
  const [isAsking, setIsAsking] = useState(false);
  return (
    <>
      <p>
        The people and cafés are made up, and what you do stays in this browser. There is no sign-in, so there is
        nothing to sign out of.
      </p>
      <button type="button" className={button.secondary} onClick={() => setIsAsking(true)}>
        Reset the demo
      </button>
      {isAsking ? (
        <ConfirmDialog
          title="Reset the demo?"
          confirm="Reset the demo"
          confirming="Resetting the demo"
          cancel="Leave it as it is"
          onConfirm={async () => {
            await demo.reset();
            await new DraftStore(me.id).clear();
            await refresh();
            setIsAsking(false);
            setNotice({ kind: "done", text: "Demo reset" });
          }}
          onClose={() => setIsAsking(false)}
        >
          <p>This puts the sample data back and removes anything you have added.</p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}

function SignOut({ auth }: { auth: Auth }) {
  const router = useRouter();
  const [state, setState] = useState<{ status: "idle" | "busy" } | { status: "failed"; message: string }>({
    status: "idle",
  });

  async function signOut() {
    if (state.status === "busy") return;
    setState({ status: "busy" });
    try {
      await auth.signOut();
      // Whoever signs in next should not land in settings.
      router.replace("/");
    } catch (error) {
      setState({ status: "failed", message: toRepoError(error).message });
    }
  }

  return (
    <>
      <p>Signing out affects this device only.</p>
      {state.status === "failed" ? <Message text={state.message} /> : null}
      <button
        type="button"
        className={button.secondary}
        aria-disabled={state.status === "busy"}
        onClick={() => void signOut()}
      >
        {state.status === "busy" ? "Signing out" : "Sign out"}
      </button>
    </>
  );
}
