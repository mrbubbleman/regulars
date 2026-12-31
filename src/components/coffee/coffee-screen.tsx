"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { characters, newId } from "@/lib/draft";
import { useRepo } from "@/lib/repo";
import { MAX_COMMENT, type Coffee, type Comment, type Report, type Snapshot } from "@/lib/types";
import { commentChange, deleteCommentChange } from "../changes";
import { MoreIcon } from "../icons";
import dialogs from "../people/dialogs.module.css";
import { PersonCup } from "../people/person-cup";
import { ReportDialog } from "../people/report-dialog";
import { BackLink } from "../shell/back-link";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Gate } from "../ui/gate";
import { KeyboardInset } from "../ui/keyboard-inset";
import { LoadingRows } from "../ui/loading-rows";
import { personHref, viewOf } from "../view";
import { count, peopleWords, sentence, whenWords } from "../words";
import { KnownCoffee } from "./coffee-entry";
import styles from "./coffee-screen.module.css";

const COUNT_FROM = 40;

export function CoffeeScreen({ id }: { id: string }) {
  return (
    <main id="content" className={styles.page}>
      <Gate
        loading={
          <>
            <BackLink fallback="/" />
            <LoadingRows label="Getting this coffee" rows={2} />
          </>
        }
      >
        {(snapshot) => {
          const coffee = snapshot.coffees.find((row) => row.id === id);
          return coffee ? <Known key={id} coffee={coffee} snapshot={snapshot} /> : <Gone />;
        }}
      </Gate>
    </main>
  );
}

function Gone() {
  return (
    <div className={styles.gone}>
      <BackLink fallback="/" />
      <h1>This coffee is not here any more</h1>
      <p>It was deleted, or it belongs to someone you do not follow.</p>
      <Link href="/" className={button.secondary}>
        Go to the feed
      </Link>
    </div>
  );
}

function Known({ coffee, snapshot }: { coffee: Coffee; snapshot: Snapshot }) {
  const { me } = snapshot;
  const isMine = coffee.userId === me.id;
  const comments = snapshot.comments.filter((comment) => comment.coffeeId === coffee.id);
  const [menu, setMenu] = useState<Comment | null>(null);
  const [report, setReport] = useState<{ what: string; target: Report["target"] } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const { act } = useRepo();

  async function post(text: string): Promise<boolean> {
    const posting = act(commentChange({ id: newId(), coffeeId: coffee.id, text }));
    requestAnimationFrame(() => end.current?.scrollIntoView({ block: "nearest" }));
    return posting;
  }

  return (
    <>
      <div className={styles.top}>
        <BackLink fallback="/" />
        {isMine ? null : (
          <button
            type="button"
            className={button.quiet}
            onClick={() => setReport({ what: "this coffee", target: { kind: "coffee", id: coffee.id } })}
          >
            Report<span className="visually-hidden"> this coffee</span>
          </button>
        )}
      </div>
      <h1 className="visually-hidden">Coffee and comments</h1>
      <KnownCoffee coffee={coffee} snapshot={snapshot} within="feed" alone />
      <LikedBy coffee={coffee} snapshot={snapshot} />
      <section className={styles.comments} aria-labelledby="comments">
        <h2 id="comments">{comments.length === 0 ? "No comments yet" : count(comments.length, "comment")}</h2>
        <ol>
          {comments.map((comment) => {
            const { author, text, createdAt } = comment;
            const isMe = author.id === me.id;
            return (
              <li key={comment.id}>
                <PersonCup person={author} snapshot={snapshot} className={styles.cup} />
                <div>
                  <p>
                    <Link href={isMe ? "/you" : personHref(author.username)}>{isMe ? "You" : author.name}</Link>
                    <time dateTime={createdAt.slice(0, 10)}>{sentence(whenWords(createdAt, new Date()))}</time>
                  </p>
                  <p>{text}</p>
                </div>
                <button type="button" className={dialogs.more} onClick={() => setMenu(comment)}>
                  <MoreIcon />
                  <span className="visually-hidden">More about {isMe ? "your" : `${author.name}’s`} comment</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div ref={end} className={styles.last} />
      </section>
      <Composer onPost={post} />
      <KeyboardInset />
      {menu ? (
        <Dialog title="Comment" size="note" onClose={() => setMenu(null)}>
          <div className={dialogs.body}>
            <p>{menu.text}</p>
            <div className={dialogs.menu}>
              {isMine || menu.author.id === me.id ? (
                <button
                  type="button"
                  onClick={() => {
                    setMenu(null);
                    void act(deleteCommentChange(menu.id));
                  }}
                >
                  Delete
                </button>
              ) : null}
              {menu.author.id === me.id ? null : (
                <button
                  type="button"
                  onClick={() => {
                    setMenu(null);
                    setReport({ what: "this comment", target: { kind: "comment", id: menu.id } });
                  }}
                >
                  Report
                </button>
              )}
            </div>
          </div>
        </Dialog>
      ) : null}
      {report ? <ReportDialog {...report} onClose={() => setReport(null)} /> : null}
    </>
  );
}

function LikedBy({ coffee, snapshot }: { coffee: Coffee; snapshot: Snapshot }) {
  const { names } = viewOf(snapshot);
  const likes = snapshot.likes.filter((like) => like.coffeeId === coffee.id);
  if (likes.length === 0) return null;
  const known = likes.flatMap(({ userId }) => names.get(userId) ?? []);
  const strangers = likes.length - known.length;
  const words =
    strangers > 0
      ? [...known, count(strangers, known.length > 0 ? "other" : "person", known.length > 0 ? "others" : "people")]
      : known;
  return (
    <p className={styles.liked}>
      Liked by{" "}
      {peopleWords(
        words.map((word) => (word === "You" ? "you" : word)),
        4,
      )}
    </p>
  );
}

function Composer({ onPost }: { onPost: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const left = MAX_COMMENT - characters(text);

  // Grows with what is written, up to a few lines.
  useEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = "";
    box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
  }, [text]);

  async function send() {
    const written = text.trim();
    if (written === "" || left < 0) {
      input.current?.focus();
      return;
    }
    setText("");
    const isPosted = await onPost(written);
    // Give the words back, unless something new has been started.
    if (!isPosted) setText((now) => now || written);
  }

  return (
    <form
      data-bottom-bar=""
      className={styles.composer}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <label htmlFor="comment" className="visually-hidden">
        Add a comment
      </label>
      <textarea
        id="comment"
        ref={input}
        rows={1}
        name="comment"
        autoComplete="off"
        placeholder="Add a comment"
        value={text}
        aria-describedby="comment-left"
        onChange={(event) => setText(event.target.value)}
      />
      <button type="submit" className={button.primary}>
        Post
      </button>
      <p id="comment-left" role="status">
        {left < 0
          ? `${count(-left, "character")} too many`
          : left <= COUNT_FROM
            ? `${count(left, "character")} left`
            : null}
      </p>
    </form>
  );
}
