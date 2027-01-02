import { useEffect, useRef, useState } from "react";
import type { AxiosError } from "axios";
import * as api from "../api";
import { movedOn } from "./movedOn";
import type { QueueSentence, SentenceWithAuthor, ToLookAt } from "../api/types";

// Some accounts have no last name. The teacher sees the whole name, as on
// the queue's cards.
const nameOf = ({ author }: SentenceWithAuthor) =>
  author.lastName ? `${author.firstName} ${author.lastName}` : author.firstName;

// How long the buttons stay off after the cards here have moved, as on the
// queue (pages/Admin.tsx): a press must not mark the next one, unread
const SETTLE_MS = 800;

// The list's heading, which the glance row's "Have a look" link goes to
export const HAVE_A_LOOK_ID = "have-a-look";

// Under the Teacher page's queue (tasks/claude-decide-gaps-plan.md, PR 4):
// the sentences Scribbles decided by himself after a helper was worried and
// the big helper said it's OK, and then the ones he sent back again after two
// tries (tasks/third-miss-plan.md), where nobody worried. Each one says so, with "Seen" to take it off
// the list, and the way to take the decision back (as in Recent decisions).
// Asked for when the page opens and after each decision or undo made above
// (`refresh` changes). Not shown while there's nothing to look at.
function HaveALook({
  refresh,
  onCount,
  onQueue,
  onSaid,
  saving,
  onSaving,
  holding = false,
}: {
  refresh: number;
  // How many there are now, for the glance row's link
  onCount: (count: number) => void;
  // The queue as the server has it after a decision was taken back
  onQueue: (queue: QueueSentence[]) => void;
  // What just happened, for the page's one message to screen readers
  onSaid: (said: string) => void;
  // The sentence being saved, here or elsewhere on the page: every button
  // waits for it, so two changes can't cross
  saving: string | null;
  onSaving: (id: string | null) => void;
  // The cards above have just moved, and these with them
  holding?: boolean;
}) {
  // null until it first arrives; "failed" if it couldn't be loaded the
  // first time (a later failed ask keeps the list shown)
  const [looks, setLooks] = useState<ToLookAt[] | "failed" | null>(null);
  // Which button here is saving, so "Saving…" is on that one (and on none
  // here when the sentence is saving from Recent decisions)
  const [pressed, setPressed] = useState<{ id: string; action: "seen" | "undo" } | null>(null);
  // Whether a list ever arrived, so a later failed ask keeps it
  const arrived = useRef(false);
  // Whether the list had any this visit, so "All looked at." shows once the
  // last one is seen (and the section doesn't vanish under the keyboard)
  const [had, setHad] = useState(false);
  const [failed, setFailed] = useState<false | "failed" | "stale" | { line: string }>(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  // The list whose cards have been still long enough to press
  const [settled, setSettled] = useState(looks);
  const moved = settled !== looks;
  useEffect(() => {
    if (!moved) return;
    const timer = setTimeout(() => setSettled(looks), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [moved, looks]);
  const off = saving !== null || moved || holding;
  // Where the keyboard goes after a change: the name on the card now at this
  // place (never a button there, so a held Enter can't mark it unread), or
  // the heading with none left. After a change that didn't save: the same
  // button again (`again`), so pressing it again never presses the other one; or, for a
  // sentence that changed, its name, since its words may be new.
  const focusTo = useRef<{ place: number; again?: { id: string; action: "seen" | "undo" | "name" } } | null>(null);
  const waiting = useRef(false);
  useEffect(() => {
    if (saving !== null || focusTo.current === null) return;
    // The teacher has moved on while the button was off: leave them there
    if (waiting.current && movedOn()) focusTo.current = null;
    waiting.current = false;
    if (focusTo.current === null) return;
    const { place, again } = focusTo.current;
    const same = again && list.current?.querySelector<HTMLElement>(`[data-look="${again.id}"] ${again.action === "name" ? "h3" : `button[data-${again.action}]`}`);
    // Off while the cards settle: the redraw that turns it on comes back here
    if (same instanceof HTMLButtonElement && same.disabled) {
      waiting.current = true;
      return;
    }
    focusTo.current = null;
    if (same) {
      same.focus();
      return;
    }
    const names = list.current?.querySelectorAll<HTMLElement>("li[data-look] h3") ?? [];
    const name = names[Math.min(place, names.length - 1)];
    if (name) name.focus();
    else heading.current?.focus();
  });

  const show = (rows: ToLookAt[]) => {
    // The first cards shown: nothing has moved
    if (!arrived.current) setSettled(rows);
    arrived.current = true;
    setLooks(rows);
    if (rows.length > 0) setHad(true);
    onCount(rows.length);
  };

  useEffect(() => {
    let current = true;
    api
      .fetchLooks()
      .then(({ data }) => {
        if (!current) return;
        if (Array.isArray(data)) show(data);
        else throw new Error("not a list");
      })
      .catch((error) => {
        if (!current) return;
        // The first time: say so (and no link to it). Later: keep the list.
        if (arrived.current) return;
        onCount(0);
        // A server without this list yet (a preview, or the moment before
        // a new server is live): nothing to show, and nothing wrong to say
        if ((error as AxiosError).response?.status === 404) setLooks([]);
        else setLooks("failed");
      });
    return () => {
      current = false;
    };
    // (show and onCount change with every redraw; what's asked for depends
    // only on refresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  // A full list: how many more worries wait behind it
  const more = Array.isArray(looks) ? (looks.find((row) => row.more)?.more ?? 0) : 0;

  const left = (count: number) => (count === 0 ? " All looked at." : ` ${count} left to look at.`);

  // The list again after a change that didn't happen, so the out-of-date
  // card doesn't stay to fail again
  const reload = async () => {
    try {
      const { data } = await api.fetchLooks();
      if (Array.isArray(data)) show(data);
    } catch {
      // keep the list shown
    }
  };

  async function seen(sentence: ToLookAt, place: number) {
    if (off) return;
    setPressed({ id: sentence._id, action: "seen" });
    onSaving(sentence._id);
    setFailed(false);
    try {
      const { data } = await api.markSeen(sentence);
      if (!Array.isArray(data)) throw new Error("not a list");
      show(data);
      onSaid(`Seen ${nameOf(sentence)}'s sentence.${left(data.length)}`);
      focusTo.current = { place };
    } catch (error) {
      const stale = (error as AxiosError).response?.status === 409 || (error as AxiosError).response?.status === 404;
      setFailed(stale ? "stale" : "failed");
      if (stale) await reload();
      focusTo.current = { place, again: { id: sentence._id, action: stale ? "name" : "seen" } };
    }
    setPressed(null);
    onSaving(null);
  }

  async function undo(sentence: ToLookAt, place: number) {
    if (off) return;
    setPressed({ id: sentence._id, action: "undo" });
    onSaving(sentence._id);
    setFailed(false);
    const status = sentence.approved ? "approve" : "redo";
    try {
      const { data } = await api.undoDecision(status, sentence);
      onQueue(data.queue);
      // Back in the queue, so off this list (its mark stays until a
      // teacher decides it there)
      const rest = Array.isArray(looks) ? looks.filter((s) => s._id !== sentence._id) : [];
      show(rest);
      onSaid(
        (status === "approve"
          ? `Took ${nameOf(sentence)}'s sentence out of the gallery. It's waiting for you again.`
          : `${nameOf(sentence)}'s sentence isn't sent back any more. It's waiting for you again.`) + left(rest.length)
      );
      focusTo.current = { place };
    } catch (error) {
      const response = (error as AxiosError<{ message?: string; paused?: boolean }>).response;
      const pausedLine =
        response?.data?.paused === true && typeof response.data.message === "string" && response.data.message;
      const stale = (response?.status === 409 || response?.status === 404) && !pausedLine;
      setFailed(pausedLine ? { line: `${pausedLine}.` } : stale ? "stale" : "failed");
      if (stale) await reload();
      focusTo.current = { place, again: { id: sentence._id, action: stale ? "name" : "undo" } };
    }
    setPressed(null);
    onSaving(null);
  }

  // Nothing to look at, and nothing was: no section at all
  if (looks === null || (Array.isArray(looks) && looks.length === 0 && !had)) return null;

  return (
    <section className="paper-review__looks" aria-labelledby={HAVE_A_LOOK_ID}>
      <h2 id={HAVE_A_LOOK_ID} ref={heading} tabIndex={-1}>
        Have a look
      </h2>
      <p className="paper-review__waited">
        Scribbles decided these. Each card says why it&apos;s here. Read them when you can.
      </p>
      {failed && (
        <p className="paper-review__failed" role="alert">
          {typeof failed === "object"
            ? failed.line
            : failed === "stale"
              ? "This sentence changed or someone already looked at it. Here's the latest."
              : "That didn't save. If the sentence is still here, press the button again."}
        </p>
      )}
      {looks === "failed" ? (
        <p role="alert">
          We couldn&apos;t load the sentences to look at. Check your internet connection, then open the page
          again.
        </p>
      ) : looks.length === 0 ? (
        <p>All looked at.</p>
      ) : (
        <ol ref={list} className="paper-review__decisions" aria-label="Sentences to look at">
          {looks.map((sentence, place) => {
            const name = nameOf(sentence);
            const undoLabel = sentence.approved ? "Take out of gallery" : "Undo send back";
            const decidedId = `look-decided-${sentence._id}`;
            const savingHere = saving === sentence._id && pressed?.id === sentence._id;
            const savingSeen = savingHere && pressed.action === "seen";
            const savingUndo = savingHere && pressed.action === "undo";
            const earlier = sentence.earlierShows ?? [];
            return (
              <li className="paper-review__card" key={sentence._id} data-look={sentence._id}>
                <div className="paper-review__who">
                  <h3 tabIndex={-1}>{name}</h3>
                  <span className="paper-review__waited">{sentence.approved ? "In the gallery" : "Sent back"}</span>
                  <span className="paper-review__by-scribbles" id={decidedId}>
                    Scribbles decided
                  </span>
                </div>
                <p className="paper-review__show">{sentence.show}</p>
                {/* What worried, when the kid has changed it since (as in
                    the queue's Check in cards) */}
                {earlier.length > 0 && (
                  <div className="paper-review__earlier">
                    <p className="paper-review__earlier-label">{`Before ${sentence.author.firstName} changed it, it said:`}</p>
                    {earlier.map((words, at) => (
                      <blockquote key={`${at} ${words}`} className="paper-review__earlier-show">
                        {words}
                      </blockquote>
                    ))}
                  </div>
                )}
                <div className="paper-scribbles-note paper-scribbles-note--look" role="note">
                  <span className="paper-scribbles-note__sticker">Have a look</span>
                  <p className="paper-scribbles-note__title">
                    <span className="visually-hidden">Scribbles: </span>
                    {sentence.stuck
                      ? `${sentence.author.firstName} may be stuck on this one.`
                      : earlier.length === 0
                        ? "It looked like a worry at first."
                        : sentence.worriedNow
                          ? "It looked like a worry at first, and so did what it said before."
                          : "What it said before looked like a worry at first."}
                  </p>
                  <p className="paper-scribbles-note__said">
                    {sentence.stuck
                      ? "I sent it back with more help. Nothing is waiting for you, but read it when you can. If it worries you, press Undo send back."
                      : "My helpers read it and said it's OK, so I decided it."}
                  </p>
                </div>
                <div className="paper-review__decide">
                  <button
                    type="button"
                    data-seen
                    className="paper-btn paper-review__cancel"
                    aria-label={savingSeen ? `Saving: ${name}'s sentence` : `Seen: ${name}'s sentence`}
                    aria-describedby={decidedId}
                    disabled={off}
                    onClick={() => seen(sentence, place)}
                  >
                    {savingSeen ? "Saving…" : "Seen"}
                  </button>
                  <button
                    type="button"
                    data-undo
                    className="paper-btn paper-review__cancel"
                    aria-label={savingUndo ? `Saving: ${name}'s sentence` : `${undoLabel}: ${name}'s sentence`}
                    aria-describedby={decidedId}
                    disabled={off}
                    onClick={() => undo(sentence, place)}
                  >
                    {savingUndo ? "Saving…" : undoLabel}
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {more > 0 && <p>And {more} more.</p>}
    </section>
  );
}

export default HaveALook;
