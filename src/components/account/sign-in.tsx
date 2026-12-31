"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { RepoError } from "@/lib/errors";
import { toRepoError } from "@/lib/repo";
import type { Auth } from "@/lib/types";
import { evenly } from "../cup/crema";
import { Cup } from "../cup/cup";
import { Wordmark } from "../shell/wordmark";
import button from "../ui/button.module.css";
import { Message } from "../ui/message";
import styles from "./account.module.css";
import { NameCup } from "./name-cup";
import { linkProblem, wantedPath } from "./return-to";
import { keepSentEmail, readSentEmail, secondsToWait, type SentEmail } from "./sent-email";
import { TextField } from "./text-field";
import { Welcome } from "./welcome";

/** The cup from the wordmark. */
const CREMA = evenly(["chocolate", "caramel", "creamy"]);
const CODE_LENGTH = 6;

interface SignInProps {
  auth: Auth;
  /** They came by an invite, which waits in the address until they have an account. */
  invited: boolean;
}

/** Only shown once the browser has said that nobody is signed in, so it can read the address as it starts. */
export function SignIn({ auth, invited }: SignInProps) {
  const [badLink] = useState(() => linkProblem(window.location.hash));
  const [last, setLast] = useState(readSentEmail);
  const [step, setStep] = useState<"email" | "code">(last && !badLink ? "code" : "email");

  // Said once. Left in the address, it would be said again after a reload.
  useEffect(() => {
    if (badLink) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, [badLink]);

  function remember(sent: SentEmail) {
    keepSentEmail(sent);
    setLast(sent);
    setStep("code");
  }

  if (step === "code" && last) {
    return (
      <Welcome>
        <p className={styles.brand}>
          <Wordmark />
        </p>
        <CodeStep auth={auth} sent={last} onSent={remember} onBack={() => setStep("email")} />
      </Welcome>
    );
  }
  const form = <EmailStep auth={auth} start={last?.email ?? ""} badLink={badLink} onSent={remember} />;
  if (invited) {
    return (
      <Welcome
        cup={
          <>
            <Cup flavours={CREMA} rim="back" detail="large" />
            <NameCup name="" />
          </>
        }
      >
        <h1>A friend invited you</h1>
        <p>Regulars is where friends rank the cafés they go to. Sign in to see who asked you.</p>
        {form}
      </Welcome>
    );
  }
  return (
    <Welcome>
      <h1>
        <Wordmark />
      </h1>
      <p>The coffees you and your friends drink, ranked and mapped.</p>
      {form}
    </Welcome>
  );
}

interface EmailStepProps {
  auth: Auth;
  start: string;
  badLink: string | null;
  onSent: (sent: SentEmail) => void;
}

function EmailStep({ auth, start, badLink, onSent }: EmailStepProps) {
  const [email, setEmail] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState<{ status: "idle" | "busy" } | { status: "failed"; error: RepoError }>({
    status: "idle",
  });
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.status === "busy") return;
    const address = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setProblem(address === "" ? "Enter your email address." : "That is not a whole email address. Check it.");
      input.current?.focus();
      return;
    }
    setSending({ status: "busy" });
    try {
      await auth.sendEmail(address, wantedPath(window.location.href));
      onSent({ email: address, sentAt: Date.now() });
    } catch (error) {
      setSending({ status: "failed", error: toRepoError(error) });
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      {badLink && sending.status !== "failed" ? <Message text={badLink} /> : null}
      <TextField
        ref={input}
        id="sign-in-email"
        label="Email"
        hint="We send you a link, so there is no password. If you are new, this makes your account."
        problem={problem}
        type="email"
        name="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          setProblem(null);
        }}
      />
      {sending.status === "failed" ? (
        <Message text={sending.error.message}>
          {sending.error.code === "rate-limited" ? (
            <button
              type="button"
              className={button.quiet}
              onClick={() => onSent({ email: email.trim(), sentAt: Date.now() })}
            >
              I have a code
            </button>
          ) : null}
        </Message>
      ) : null}
      <button type="submit" className={button.primary} aria-disabled={sending.status === "busy"}>
        {sending.status === "busy" ? "Sending the link" : "Email me a link"}
      </button>
    </form>
  );
}

interface CodeStepProps {
  auth: Auth;
  sent: SentEmail;
  onSent: (sent: SentEmail) => void;
  onBack: () => void;
}

function CodeStep({ auth, sent, onSent, onBack }: CodeStepProps) {
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<"checking" | "sending" | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isSentAgain, setIsSentAgain] = useState(false);
  const wait = useSecondsToWait(sent.sentAt);
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (code.length !== CODE_LENGTH) {
      setProblem(`The code is ${CODE_LENGTH} digits.`);
      input.current?.focus();
      return;
    }
    setBusy("checking");
    setTrouble(null);
    try {
      // The page changes by itself once the session arrives.
      await auth.verifyCode(sent.email, code);
      keepSentEmail(null);
    } catch (error) {
      const { code: reason, message } = toRepoError(error);
      setBusy(null);
      if (reason === "invalid") {
        setProblem(message);
        input.current?.select();
      } else {
        setTrouble(message);
      }
    }
  }

  async function sendAgain() {
    if (busy || wait > 0) return;
    setBusy("sending");
    setTrouble(null);
    setIsSentAgain(false);
    try {
      await auth.sendEmail(sent.email, wantedPath(window.location.href));
      setIsSentAgain(true);
      setCode("");
      setProblem(null);
      onSent({ email: sent.email, sentAt: Date.now() });
    } catch (error) {
      setTrouble(toRepoError(error).message);
    }
    setBusy(null);
  }

  return (
    <>
      <h1>Check your email</h1>
      <p>
        We sent a link to <strong>{sent.email}</strong>. Open it on this device to sign in. It can take a minute, or
        land in spam.
      </p>
      <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
        <TextField
          ref={input}
          id="sign-in-code"
          label="6-digit code"
          hint="If your email has a code, you can type it here instead."
          problem={problem}
          className={styles.code}
          type="text"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH));
            setProblem(null);
          }}
        />
        {trouble ? <Message text={trouble} /> : null}
        <button type="submit" className={button.primary} aria-disabled={busy !== null}>
          {busy === "checking" ? "Signing in" : "Sign in"}
        </button>
      </form>
      <div className={styles.others}>
        <button
          type="button"
          className={button.secondary}
          aria-disabled={wait > 0 || busy !== null}
          onClick={() => void sendAgain()}
        >
          {busy === "sending" ? "Sending the email" : "Send the email again"}
          {wait > 0 ? <span className={styles.wait}>in {wait} s</span> : null}
        </button>
        <button type="button" className={button.quiet} onClick={onBack}>
          Use another email
        </button>
        <p role="status" className="visually-hidden">
          {isSentAgain ? "Email sent again" : ""}
        </p>
      </div>
    </>
  );
}

function useSecondsToWait(sentAt: number): number {
  const [now, setNow] = useState(() => Date.now());
  const wait = secondsToWait(sentAt, now);
  const isWaiting = wait > 0;

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isWaiting, sentAt]);

  return wait;
}
