"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DraftStore,
  emptyDraft,
  hasContent,
  missingFrom,
  newId,
  toNewCoffee,
  type Draft,
  type Missing,
} from "@/lib/draft";
import type { RepoError } from "@/lib/errors";
import { preparePhoto } from "@/lib/photo";
import { toRepoError } from "@/lib/repo";
import { cafeKey, groupCafes } from "@/lib/taste";
import type { Cafe, Repo, Snapshot } from "@/lib/types";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import { cafeHref, viewOf } from "../view";
import { joinWords } from "../words";
import { CafeField } from "./cafe-field";
import { knownCafes, usualDrink, type CafeOption } from "./cafe-options";
import { DrinkField, VerdictField } from "./choices";
import { bringToField } from "./field";
import { FlavourField } from "./flavour-field";
import styles from "./log-form.module.css";
import { NoteField } from "./note-field";
import { PhotoField } from "./photo-field";

type PhotoState =
  | { status: "none" }
  | { status: "reading" }
  | { status: "ready"; blob: Blob; url: string }
  | { status: "failed"; message: string };

type SaveState =
  { status: "idle" } | { status: "incomplete" } | { status: "saving" } | { status: "failed"; error: RepoError };

const PROBLEMS: Record<Missing, string> = {
  cafe: "Choose a café",
  drink: "Choose a drink",
  flavours: "Choose at least one",
  verdict: "Choose one",
};

function stillNeeded(missing: readonly Missing[]): string {
  const things = { cafe: "a café", drink: "a drink", flavours: "a flavour", verdict: "whether you’d go back" };
  return `Still needed: ${joinWords(missing.map((name) => things[name]))}.`;
}

interface Start {
  draft: Draft;
  offer: Cafe | null;
  /** The link named a café that is not on this map. */
  unknownCafe: boolean;
}

/** Picks up the saved draft, and works out what a link to /add?cafe= means for it. */
function begin(store: DraftStore, snapshot: Snapshot, requested: string | null): Start {
  const saved = store.read() ?? emptyDraft();
  const { cafe } = saved;
  // A café can go, for instance when the demo is reset. Its id would then be refused when saving.
  const gone = cafe !== null && "id" in cafe && !snapshot.cafes.some(({ id }) => id === cafe.id);
  const draft = gone ? { ...saved, cafe: null } : saved;
  if (requested === null) return { draft, offer: null, unknownCafe: false };

  const groups = groupCafes(snapshot);
  const asked = groups.find((group) => group.key === requested)?.cafe;
  if (!asked) return { draft, offer: null, unknownCafe: true };
  const same = draft.cafe !== null && "id" in draft.cafe && cafeKey(draft.cafe) === requested;
  if (draft.cafe && !same) return { draft, offer: asked, unknownCafe: false };
  const drink = draft.drink ?? usualDrink(groups, asked, snapshot.me.id);
  return { draft: { ...draft, cafe: asked, drink }, offer: null, unknownCafe: false };
}

interface LogFormProps {
  repo: Repo;
  snapshot: Snapshot;
  requestedCafe: string | null;
  refresh: () => Promise<Snapshot | null>;
}

/** Only rendered in the browser, once the snapshot is there, so it can read the draft straight away. */
export function LogForm({ repo, snapshot, requestedCafe, refresh }: LogFormProps) {
  const router = useRouter();
  const [store] = useState(() => new DraftStore(snapshot.me.id));
  const [start] = useState(() => begin(store, snapshot, requestedCafe));
  const [draft, setDraft] = useState(start.draft);
  const [offer, setOffer] = useState(start.offer);
  const [photo, setPhoto] = useState<PhotoState>({ status: "none" });
  const [kept, setKept] = useState(true);
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  /** Goes up with each fresh start, so the note folds away again. */
  const [round, setRound] = useState(0);
  const [clearing, setClearing] = useState(false);
  /** The newest choice wins when a second photo is picked before the first is ready. */
  const preparing = useRef<Promise<PhotoState> | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => groupCafes(snapshot), [snapshot]);
  const known = useMemo(() => knownCafes(groups, snapshot.me.id), [groups, snapshot.me.id]);
  const usual = usualDrink(groups, draft.cafe, snapshot.me.id);
  const missing = missingFrom(draft);
  const problem = (name: Missing) => (save.status === "incomplete" && missing.includes(name) ? PROBLEMS[name] : null);

  function update(changes: Partial<Draft>) {
    // A late tap while the next page loads would open the form again, and a second save would log a second coffee.
    if (save.status === "saving") return;
    const next = { ...draft, ...changes };
    setDraft(next);
    setKept(store.write(next));
    // What went wrong last time is out of date, but the list of missing things is still being worked through.
    if (save.status === "failed" || missingFrom(next).length === 0) setSave({ status: "idle" });
  }

  function showPhoto(next: PhotoState) {
    if (photo.status === "ready") URL.revokeObjectURL(photo.url);
    setPhoto(next);
  }

  // The link has done its work. Left in the address, it would argue with the draft after a refresh.
  const firstDraft = start.draft;
  const settled = start.offer === null;
  useEffect(() => {
    if (requestedCafe === null || !settled) return;
    store.write(firstDraft);
    window.history.replaceState(null, "", "/add");
  }, [requestedCafe, settled, store, firstDraft]);

  useEffect(() => {
    let current = true;
    void store.readPhoto(firstDraft.id).then((blob) => {
      if (!current || !blob) return;
      const url = URL.createObjectURL(blob);
      setPhoto((now) => (now.status === "none" ? { status: "ready", blob, url } : now));
    });
    return () => {
      current = false;
    };
  }, [store, firstDraft.id]);

  function chooseCafe(cafe: CafeOption) {
    update({ cafe, drink: draft.drink ?? usualDrink(groups, cafe, snapshot.me.id) });
    settleOffer();
    // The button that was pressed has gone, so put focus on the next thing to do.
    requestAnimationFrame(() => bringToField("cafe", bar.current));
  }

  function settleOffer() {
    setOffer(null);
    window.history.replaceState(null, "", "/add");
  }

  function choosePhoto(file: File) {
    showPhoto({ status: "reading" });
    const work = preparePhoto(file).then(
      async (blob): Promise<PhotoState> => {
        const stored = await store.writePhoto(draft.id, blob);
        if (!stored) setKept(false);
        return { status: "ready", blob, url: URL.createObjectURL(blob) };
      },
      (error: unknown): PhotoState => ({ status: "failed", message: toRepoError(error).message }),
    );
    preparing.current = work;
    void work.then((result) => {
      if (preparing.current !== work) return;
      preparing.current = null;
      setPhoto(result);
    });
  }

  function removePhoto() {
    preparing.current = null;
    showPhoto({ status: "none" });
    void store.writePhoto(draft.id, null);
  }

  async function submit({ withPhoto }: { withPhoto: boolean }) {
    if (save.status === "saving") return;
    const first = missing[0];
    if (first) {
      setSave({ status: "incomplete" });
      // Next frame, when the bar has its message and its full height.
      requestAnimationFrame(() => bringToField(first, bar.current));
      return;
    }
    setSave({ status: "saving" });
    const finished = preparing.current ? await preparing.current : photo;
    let sending = draft;
    if (store.wasSaved(draft.id)) {
      // Another tab has logged the coffee this draft began as. Kept, so that a retry sends the same id again.
      sending = { ...draft, id: newId() };
      setDraft(sending);
      store.write(sending);
    }
    const input = toNewCoffee(sending, withPhoto && finished.status === "ready" ? finished.blob : null);
    if (!input) return;
    try {
      const { cafeId, unranked } = await repo.addCoffee(input);
      store.markSaved(sending.id);
      await store.clear();
      const after = await refresh();
      // Replaced, so Back does not return to a form that has been sent.
      router.replace(after ? nextPage(after, cafeId, unranked) : "/");
    } catch (error) {
      setSave({ status: "failed", error: toRepoError(error) });
    }
  }

  function clear() {
    preparing.current = null;
    showPhoto({ status: "none" });
    setDraft(emptyDraft());
    setSave({ status: "idle" });
    setOffer(null);
    setRound((count) => count + 1);
    setKept(true);
    setClearing(false);
    void store.clear();
  }

  return (
    // Not a form element: the café dialog has a form of its own, and one cannot sit inside another.
    <div className={styles.form}>
      {hasContent(draft) || photo.status !== "none" ? (
        <button type="button" className={`${button.quiet} ${styles.again}`} onClick={() => setClearing(true)}>
          Start again
        </button>
      ) : null}

      <div className={styles.column}>
        <PhotoField photo={photo} onChoose={choosePhoto} onRemove={removePhoto} />
        <CafeField
          cafe={draft.cafe}
          known={known}
          offer={offer}
          problem={problem("cafe")}
          hint={start.unknownCafe && !draft.cafe ? "That café is not on your map" : undefined}
          onChoose={chooseCafe}
          onDeclineOffer={settleOffer}
        />
        <DrinkField
          drink={draft.drink}
          hint={draft.drink !== null && draft.drink === usual ? "Same as last time" : undefined}
          problem={problem("drink")}
          onChange={(drink) => update({ drink })}
        />
      </div>

      <div className={styles.column}>
        <FlavourField
          chosen={draft.flavours}
          rim={draft.verdict ?? "none"}
          problem={problem("flavours")}
          onChange={(flavours) => update({ flavours })}
        />
        <VerdictField
          verdict={draft.verdict}
          problem={problem("verdict")}
          onChange={(verdict) => update({ verdict })}
        />
        <NoteField key={round} note={draft.note} onChange={(note) => update({ note })} />
        {kept ? null : (
          <p className={styles.unkept}>This browser is not keeping drafts. Save before you leave this page.</p>
        )}
        <div className={styles.bar} ref={bar} data-bottom-bar="">
          {save.status === "incomplete" && missing.length > 0 ? <Message text={stillNeeded(missing)} /> : null}
          {save.status === "failed" ? (
            <Message text={`Not saved. ${save.error.message}`}>
              {save.error.code === "storage-full" && photo.status === "ready" ? (
                <button type="button" className={button.quiet} onClick={() => void submit({ withPhoto: false })}>
                  Save without the photo
                </button>
              ) : null}
            </Message>
          ) : null}
          <button
            type="button"
            className={`${button.primary} ${button.wide}`}
            aria-disabled={save.status === "saving"}
            onClick={() => void submit({ withPhoto: true })}
          >
            {save.status === "saving" ? "Saving coffee" : "Save coffee"}
          </button>
        </div>
      </div>

      {clearing ? (
        <Dialog title="Start again?" size="note" onClose={() => setClearing(false)}>
          <div className={styles.clearing}>
            <p>This clears everything you have entered for this coffee, including the photo.</p>
            <button type="button" className={button.secondary} onClick={clear}>
              Clear it
            </button>
            <button type="button" className={button.quiet} onClick={() => setClearing(false)}>
              Keep going
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

/** To the comparisons when the café has just joined a list with others in it. Otherwise to the café. */
function nextPage(snapshot: Snapshot, cafeId: string, unranked: boolean): string {
  const { keyOf, myList, myPlaces } = viewOf(snapshot);
  const key = keyOf.get(cafeId) ?? cafeId;
  const verdict = myPlaces.get(key)?.verdict;
  const hasOthers = myList.some((ranked) => ranked.key !== key && ranked.verdict === verdict);
  return unranked && hasOthers ? `/rank/${encodeURIComponent(key)}?saved` : `${cafeHref(key)}?saved`;
}
