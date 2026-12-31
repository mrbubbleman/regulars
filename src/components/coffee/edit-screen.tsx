"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Missing } from "@/lib/draft";
import type { RepoError } from "@/lib/errors";
import { preparePhoto } from "@/lib/photo";
import { toRepoError, useRepo } from "@/lib/repo";
import type { Coffee, CoffeeEdit, PhotoChange, Repo, Snapshot } from "@/lib/types";
import { LoadingForm } from "../add/add-screen";
import { DrinkField, VerdictField } from "../add/choices";
import { bringToField } from "../add/field";
import { FlavourField } from "../add/flavour-field";
import form from "../add/log-form.module.css";
import { NoteField } from "../add/note-field";
import { PhotoField } from "../add/photo-field";
import { BackLink } from "../shell/back-link";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Gate } from "../ui/gate";
import { KeyboardInset } from "../ui/keyboard-inset";
import { Message } from "../ui/message";
import { cafeHref, coffeeHref, viewOf } from "../view";
import styles from "./edit-screen.module.css";

export function EditScreen({ id }: { id: string }) {
  /** Between deleting the coffee and the next page, when it is rightly not here. */
  const [isDeleted, setIsDeleted] = useState(false);
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <BackLink fallback={coffeeHref(id)} />
        <h1>Edit coffee</h1>
      </header>
      <Gate loading={<LoadingForm label="Getting this coffee" />}>
        {(snapshot, repo) => {
          const coffee = snapshot.coffees.find((row) => row.id === id && row.userId === snapshot.me.id);
          if (isDeleted) return <LoadingForm label="Coffee deleted" />;
          return coffee ? (
            <EditForm key={id} coffee={coffee} snapshot={snapshot} repo={repo} onDeleted={() => setIsDeleted(true)} />
          ) : (
            <NotMine />
          );
        }}
      </Gate>
      <KeyboardInset />
    </main>
  );
}

function NotMine() {
  return (
    <div className={styles.none}>
      <p>There is no coffee of yours here to edit. It may have been deleted already.</p>
      <Link href="/you" className={button.secondary}>
        See your coffees
      </Link>
    </div>
  );
}

type PhotoEdit =
  | { status: "none" }
  | { status: "reading" }
  /** Without a blob it is the photo that was already there. */
  | { status: "ready"; url: string; blob: Blob | null }
  | { status: "failed"; message: string };

type SaveState = { status: "idle" | "saving" | "deleting" } | { status: "failed"; error: RepoError };

interface EditFormProps {
  coffee: Coffee;
  snapshot: Snapshot;
  repo: Repo;
  onDeleted: () => void;
}

function EditForm({ coffee, snapshot, repo, onDeleted }: EditFormProps) {
  const router = useRouter();
  const { refresh, setNotice } = useRepo();
  // Kept as it was when the page opened, so that nothing moves under the form while it saves.
  const [original] = useState(coffee);
  const [edit, setEdit] = useState<Omit<CoffeeEdit, "photo">>({
    drink: coffee.drink,
    flavours: coffee.flavours,
    verdict: coffee.verdict,
    note: coffee.note,
  });
  const [photo, setPhoto] = useState<PhotoEdit>(
    coffee.photoUrl ? { status: "ready", url: coffee.photoUrl, blob: null } : { status: "none" },
  );
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  const [hasTried, setHasTried] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const preparing = useRef<Promise<PhotoEdit> | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const view = viewOf(snapshot);
  const key = view.keyOf.get(original.cafeId) ?? original.cafeId;
  const cafe = view.byKey.get(key)?.cafe;
  const missing: Missing | null = edit.flavours.length === 0 ? "flavours" : null;
  const isBusy = save.status !== "idle" && save.status !== "failed";

  // Pictures chosen here are held in memory until they are let go.
  const chosen = photo.status === "ready" && photo.blob ? photo.url : null;
  useEffect(() => {
    if (chosen === null) return;
    return () => URL.revokeObjectURL(chosen);
  }, [chosen]);

  function choosePhoto(file: File) {
    setPhoto({ status: "reading" });
    const work = preparePhoto(file).then(
      (blob): PhotoEdit => ({ status: "ready", blob, url: URL.createObjectURL(blob) }),
      (error: unknown): PhotoEdit => ({ status: "failed", message: toRepoError(error).message }),
    );
    preparing.current = work;
    void work.then((result) => {
      if (preparing.current !== work) return;
      preparing.current = null;
      setPhoto(result);
    });
  }

  function change(changes: Partial<typeof edit>) {
    setEdit({ ...edit, ...changes });
    if (save.status === "failed") setSave({ status: "idle" });
  }

  async function submit() {
    if (isBusy) return;
    if (missing) {
      setHasTried(true);
      requestAnimationFrame(() => bringToField(missing, bar.current));
      return;
    }
    setSave({ status: "saving" });
    const finished = preparing.current ? await preparing.current : photo;
    try {
      await repo.updateCoffee(original.id, { ...edit, photo: photoChange(original, finished) });
      const after = await refresh();
      const placed = after ? viewOf(after).myPlaces.get(key) : undefined;
      const hasMoved = placed !== undefined && placed.verdict !== view.myPlaces.get(key)?.verdict;
      setNotice({ kind: "done", text: "Changes saved" });
      // A new verdict puts the café in the middle of another list, so it needs comparing again.
      router.replace(hasMoved ? `/rank/${encodeURIComponent(key)}` : cafeHref(key));
    } catch (error) {
      setSave({ status: "failed", error: toRepoError(error) });
    }
  }

  async function remove() {
    if (isBusy) return;
    setDeleting(false);
    setSave({ status: "deleting" });
    try {
      await repo.deleteCoffee(original.id);
      onDeleted();
      setNotice({ kind: "done", text: "Coffee deleted" });
      router.replace("/you");
      await refresh();
    } catch (error) {
      setSave({ status: "failed", error: toRepoError(error) });
    }
  }

  return (
    <div className={form.form}>
      <div className={form.column}>
        <p className={styles.cafe}>
          <strong>{cafe?.name}</strong>
          {cafe?.address ? <span>{cafe.address}</span> : null}
        </p>
        <PhotoField
          photo={photo}
          onChoose={choosePhoto}
          onRemove={() => {
            preparing.current = null;
            setPhoto({ status: "none" });
          }}
        />
        <DrinkField drink={edit.drink} hint={undefined} problem={null} onChange={(drink) => change({ drink })} />
      </div>
      <div className={form.column}>
        <FlavourField
          chosen={edit.flavours}
          rim={edit.verdict}
          problem={hasTried && missing ? "Choose at least one" : null}
          onChange={(flavours) => change({ flavours })}
        />
        <VerdictField verdict={edit.verdict} problem={null} onChange={(verdict) => change({ verdict })} />
        <NoteField note={edit.note} onChange={(note) => change({ note })} />
        <button type="button" className={`${button.quiet} ${styles.delete}`} onClick={() => setDeleting(true)}>
          Delete this coffee
        </button>
        <div className={form.bar} ref={bar}>
          {save.status === "failed" ? <Message text={`Nothing has changed. ${save.error.message}`} /> : null}
          <button
            type="button"
            className={`${button.primary} ${button.wide}`}
            aria-disabled={isBusy}
            onClick={() => void submit()}
          >
            {save.status === "saving" ? "Saving changes" : "Save changes"}
          </button>
        </div>
      </div>
      {deleting ? (
        <Dialog title="Delete this coffee?" size="note" onClose={() => setDeleting(false)}>
          <div className={form.clearing}>
            <p>Its note, photo, likes and comments go too. This cannot be undone.</p>
            <button type="button" className={button.secondary} onClick={() => void remove()}>
              Delete coffee
            </button>
            <button type="button" className={button.quiet} onClick={() => setDeleting(false)}>
              Keep it
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

function photoChange(original: Coffee, photo: PhotoEdit): PhotoChange {
  if (photo.status === "ready") return photo.blob ? { kind: "replace", photo: photo.blob } : { kind: "keep" };
  // A new photo that could not be read is no reason to lose the old one.
  if (photo.status === "failed" || original.photoUrl === null) return { kind: "keep" };
  return { kind: "remove" };
}
