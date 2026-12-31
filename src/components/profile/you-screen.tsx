"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useRepo } from "@/lib/repo";
import { suggestions, weeklyStreak } from "@/lib/taste";
import type { Snapshot } from "@/lib/types";
import { DemoLabel } from "../shell/demo-label";
import button from "../ui/button.module.css";
import { Gate } from "../ui/gate";
import { viewOf } from "../view";
import { count, zoneFor } from "../words";
import { LoadingProfile } from "./loading-profile";
import { ProfileFacts } from "./profile-facts";
import { ProfileHead } from "./profile-head";
import { ProfileLists } from "./profile-lists";
import styles from "./profile.module.css";

export function YouScreen() {
  const { state } = useRepo();
  return (
    <main id="content" className={styles.page}>
      {state.status === "ready" ? null : <h1 className="visually-hidden">You</h1>}
      <div className={styles.bar}>
        <div className={styles.demo}>
          <DemoLabel />
        </div>
        <Link href="/settings">Settings</Link>
      </div>
      <Gate loading={<LoadingProfile label="Getting your coffees" />}>{(snapshot) => <You snapshot={snapshot} />}</Gate>
    </main>
  );
}

function You({ snapshot }: { snapshot: Snapshot }) {
  const { me, followers, following, requests, wants, cafes, rankings } = snapshot;
  const view = viewOf(snapshot);
  const coffees = useMemo(() => snapshot.coffees.filter((coffee) => coffee.userId === me.id), [snapshot, me.id]);
  const streak = weeklyStreak(coffees, new Date(), zoneFor(coffees));
  const forYou = useMemo(() => suggestions(snapshot).length, [snapshot]);

  return (
    <>
      <ProfileHead
        person={me}
        coffees={coffees}
        counts={[
          {
            number: followers.length,
            label: followers.length === 1 ? "follower" : "followers",
            href: "/people#followers",
          },
          { number: following.length, label: "following", href: "/people#following" },
        ]}
      />
      <ProfileFacts match={null} streak={streak} />
      <ul className={styles.shortcuts}>
        <li>
          <Link href="/map?show=been">
            Been <span>{view.myList.length}</span>
          </Link>
        </li>
        <li>
          <Link href="/map?show=want">
            Want to try <span>{wants.length}</span>
          </Link>
        </li>
        <li>
          <Link href="/map?show=for-you">
            For you <span>{forYou}</span>
          </Link>
        </li>
        <li>
          <Link href="/people">
            People{" "}
            <span data-waiting={requests.length > 0}>
              {requests.length > 0 ? count(requests.length, "request") : following.length}
            </span>
          </Link>
        </li>
      </ul>
      {coffees.length > 0 ? (
        <ProfileLists person={me} cafes={cafes} coffees={coffees} rankings={rankings} snapshot={snapshot} />
      ) : (
        <div className={styles.none}>
          <h2>Your cup is empty</h2>
          <p>It takes on the flavours of the coffees you log. Your list and your scores start here too.</p>
          <Link href="/add" className={button.primary}>
            Log a coffee
          </Link>
        </div>
      )}
    </>
  );
}
