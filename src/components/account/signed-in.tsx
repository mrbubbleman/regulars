"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Gate } from "../ui/gate";
import styles from "./account.module.css";
import { wantedPath } from "./return-to";

/** The page at /sign-in, for someone who already is. AccountGate shows the form to everybody else. */
export function SignedIn() {
  const waiting = <p role="status">Signing you in</p>;
  return (
    <main id="content" className={styles.plain}>
      <Gate loading={waiting}>
        {() => (
          <>
            {waiting}
            <GoOn />
          </>
        )}
      </Gate>
    </main>
  );
}

function GoOn() {
  const router = useRouter();
  useEffect(() => router.replace(wantedPath(window.location.href)), [router]);
  return null;
}
