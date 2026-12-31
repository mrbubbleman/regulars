"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DraftStore, emptyDraft, hasContent, missingFrom, toNewCoffee, type Draft, type Missing } from "@/lib/draft";
import type { RepoError } from "@/lib/errors";
import { preparePhoto } from "@/lib/photo";
import { toRepoError } from "@/lib/repo";
import { cafeKey, groupCafes } from "@/lib/taste";
import { MAX_NOTE, type Cafe, type Repo, type Snapshot } from "@/lib/types";
import type { Rim } from "../cup/cup";
import button from "../ui/button.module.css";
import { Dialog } from "../ui/dialog";
import { Message } from "../ui/message";
import { joinWords } from "../words";
import { CafeField } from "./cafe-field";
import { knownCafes, usualDrink, type CafeOption } from "./cafe-options";
import { DrinkField, VerdictField } from "./choices";
import { fieldId } from "./field";
import { FlavourField } from "./flavour-field";
import styles from "./log-form.module.css";
import { PhotoField, type PhotoState } from "./photo-field";

type SaveState =
  { status: "idle" } | { status: "incomplete" } | { status: "saving" } | { status: "failed"; error: RepoError };

const PROBLEMS: Record<Missing, string> = {
  cafe: "Choose a café",
  drink: "Choose a drink",
  flavours: "Choose at least one",
  verdict: "Choose one",
};

const COUNT_FROM = 40;

function stillNeeded(missing: readonly Missing[]): string {
  const things = { cafe: "a café", drink: "a drink", flavours: "a flavour", verdict: "whether you’d go back" };
  return `Still needed: ${joinWords(missing.map((name) => things[name]))}.`;
}

function rimOf(goBack: boolean | null): Rim {
  return goBack === null ? "undecided" : goBack ? "go-back" : "once";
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
  const [noteOpen, setNoteOpen] = useState(start.draft.note !== "");
  const [clearing, setClearing] = useState(false);
  /** The newest choice wins when a second photo is picked before the first is ready. */
  const preparing = useRef<Promise<PhotoState> | null>(null);
  const focusNote = useRef(false);

  const groups = useMemo(() => groupCafes(snapshot), [snapshot]);
  const known = useMemo(() => knownCafes(groups, snapshot.me.id), [groups, snapshot.me.id]);
  const usual = usualDrink(groups, draft.cafe, snapshot.me.id);
  const missing = missingFrom(draft);
  const problem = (name: Missing) => (save.status === "incomplete" && missing.includes(name) ? PROBLEMS[name] : null);

  function update(changes: Partial<Draft>) {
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
    requestAnimationFrame(() => focusField("cafe"));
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
      focusField(first);
      return;
    }
    setSave({ status: "saving" });
    const finished = preparing.current ? await preparing.current : photo;
    const input = toNewCoffee(draft, withPhoto && finished.status === "ready" ? finished.blob : null);
    if (!input) return;
    try {
      const { cafeId } = await repo.addCoffee(input);
      await store.clear();
      const after = await refresh();
      const cafe = after?.cafes.find((row) => row.id === cafeId);
      const params = new URLSearchParams({ saved: "1" });
      if (cafe) params.set("cafe", cafeKey(cafe));
      // Replaced, so Back does not return to a form that has been sent.
      router.replace(`/?${params}`);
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
    setNoteOpen(false);
    setKept(true);
    setClearing(false);
    void store.clear();
  }

  const left = MAX_NOTE - draft.note.length;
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
          rim={rimOf(draft.goBack)}
          problem={problem("flavours")}
          onChange={(flavours) => update({ flavours })}
        />
        <VerdictField goBack={draft.goBack} problem={problem("verdict")} onChange={(goBack) => update({ goBack })} />
        {noteOpen ? (
          <div className={styles.note}>
            <label htmlFor="note">Note</label>
            <textarea
              id="note"
              ref={(element) => {
                if (element && focusNote.current) element.focus();
                focusNote.current = false;
              }}
              rows={3}
              maxLength={MAX_NOTE}
              value={draft.note}
              onChange={(event) => update({ note: event.target.value })}
            />
            <p role="status">{left <= COUNT_FROM ? `${left} characters left` : null}</p>
          </div>
        ) : (
          <button
            type="button"
            className={`${button.quiet} ${styles.addNote}`}
            onClick={() => {
              focusNote.current = true;
              setNoteOpen(true);
            }}
          >
            Add a note
          </button>
        )}
        {kept ? null : (
          <p className={styles.unkept}>This browser is not keeping drafts. Save before you leave this page.</p>
        )}
        <div className={styles.bar}>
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

function focusField(name: Missing) {
  const field = document.getElementById(fieldId(name));
  field?.scrollIntoView({ block: "nearest" });
  field?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
}
