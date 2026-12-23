import { useEffect, useRef, useState } from "react";
import type { AxiosError } from "axios";
import * as api from "../api";
import type { QueueSentence, RecentDecision, SentenceWithAuthor } from "../api/types";

// How many the server sends at a time (RECENT_DECISIONS on the server): a
// full page means there may be older ones
const PAGE = 50;

// Some accounts have no last name. The teacher sees the whole name, as on
// the queue's cards.
const nameOf = ({ author }: SentenceWithAuthor) =>
  author.lastName ? `${author.firstName} ${author.lastName}` : author.firstName;

// Under the Teacher page's queue: the sentences teachers approved or sent
// back most recently, each with the way to take that decision back. An
// approved one comes out of the gallery, a sent-back one stops asking the
// student to try again, and either way it goes back into the queue above to
// be decided again. Closed until the teacher opens it, so the page reads as
// before for everyone who doesn't need it (and asks the server nothing
// more), and it asks again each time it's opened, and after each decision
// made above (`refresh` changes), so it never offers an out-of-date one.
// Each decision Scribbles made by himself (decide mode,
// tasks/decide-mode-plan.md) says "Scribbles decided", and "Only Scribbles'
// decisions" lists his alone. "Show older" goes back further in either
// list, so a teacher can check every one and take it back.
function RecentDecisions({
  refresh,
  onQueue,
  onSaid,
  saving,
  onSaving,
}: {
  refresh: number;
  // The queue as the server has it after a decision was taken back
  onQueue: (queue: QueueSentence[]) => void;
  // What just happened, for the page's one message to screen readers
  onSaid: (said: string) => void;
  // The sentence being saved, here or in the queue above: every button on
  // the page waits for it, so two changes can't cross
  saving: string | null;
  onSaving: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  // null while it's being asked for
  const [decisions, setDecisions] = useState<RecentDecision[] | "failed" | null>(null);
  // Only Scribbles' own decisions; whether there may be older ones than
  // those shown; and whether those are being asked for
  const [only, setOnly] = useState(false);
  const [more, setMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // Why Show older last failed, if it did (its own line, so the keyboard
  // can stay on the button and press it again)
  const [olderFailed, setOlderFailed] = useState(false);
  // Bumped whenever the list is asked for afresh, and when that arrives or
  // fails, so an older page asked for from the list before it is dropped, not
  // added to the new one (which would skip any between the two)
  const asked = useRef(0);
  // Say what the list now shows, once it arrives after a press on Show
  const announce = useRef(false);
  // The first of the older ones, to take the keyboard when Show older goes
  const firstOlder = useRef<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  // Why the last undo didn't happen, if it didn't: it couldn't be saved, or
  // the sentence had changed or was already taken back ("stale")
  // or its writer's family is paused (the server's own line)
  const [failed, setFailed] = useState<false | "failed" | "stale" | { line: string }>(false);
  const toggle = useRef<HTMLButtonElement>(null);
  // Set when an undo has been saved, and used (once) right after the redraw
  // that turns the buttons back on: a turned-off button can't take focus
  const focusToggle = useRef(false);
  useEffect(() => {
    if (saving !== null || !focusToggle.current) return;
    focusToggle.current = false;
    toggle.current?.focus();
  });

  useEffect(() => {
    if (!firstOlder.current) return;
    const id = firstOlder.current;
    firstOlder.current = null;
    list.current?.querySelector<HTMLButtonElement>(`[data-decision="${id}"]`)?.focus();
  });

  // While older ones load, nothing else may change the list
  const busy = saving !== null || loadingOlder;

  const fetchList = () => api.fetchRecentDecisions(only ? { by: "scribbles" } : undefined);

  useEffect(() => {
    if (!open) return;
    let current = true;
    asked.current += 1;
    fetchList()
      .then(({ data }) => {
        if (!current) return;
        asked.current += 1;
        const rows = Array.isArray(data) ? data : null;
        setDecisions(rows ?? "failed");
        setMore(rows !== null && rows.length >= PAGE);
        if (announce.current && rows) {
          onSaid(only ? `Showing Scribbles' decisions: ${rows.length}.` : `Showing all recent decisions: ${rows.length}.`);
        }
        announce.current = false;
      })
      .catch(() => {
        if (!current) return;
        asked.current += 1;
        announce.current = false;
        setDecisions("failed");
      });
    return () => {
      current = false;
    };
    // (fetchList and onSaid change with every redraw; what's asked for
    // depends only on these)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, refresh, only]);

  const pick = (scribblesOnly: boolean) => {
    if (scribblesOnly === only || busy) return;
    asked.current += 1;
    announce.current = true;
    setFailed(false);
    setOlderFailed(false);
    setDecisions(null);
    setMore(false);
    setOnly(scribblesOnly);
  };

  // The next page, after the last one shown (its date and id together, so
  // none decided in the same moment is skipped; a decision made before they
  // were dated has only its id)
  async function showOlder() {
    if (busy || !Array.isArray(decisions) || decisions.length === 0) return;
    const last = decisions[decisions.length - 1];
    const ask = asked.current;
    setLoadingOlder(true);
    setOlderFailed(false);
    try {
      const { data } = await api.fetchRecentDecisions({
        ...(only ? { by: "scribbles" as const } : {}),
        before: `${last.decidedAt ?? "undated"}_${last._id}`,
      });
      if (ask !== asked.current) return;
      if (!Array.isArray(data)) throw new Error("not a list");
      setDecisions((prev) => (Array.isArray(prev) ? [...prev, ...data] : prev));
      setMore(data.length >= PAGE);
      onSaid(data.length === 0 ? "There are no older ones." : `Showing ${data.length} more.`);
      // The keyboard goes to the first older one; with none, or when Show
      // older stays, it stays where it can carry on
      if (data.length > 0 && data.length < PAGE) firstOlder.current = data[0]._id;
      else if (data.length === 0) firstOlder.current = last._id;
    } catch {
      if (ask === asked.current) setOlderFailed(true);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function undo(sentence: SentenceWithAuthor) {
    if (busy) return;
    asked.current += 1;
    onSaving(sentence._id);
    setFailed(false);
    setOlderFailed(false);
    const status = sentence.approved ? "approve" : "redo";
    try {
      const { data } = await api.undoDecision(status, sentence);
      onQueue(data.queue);
      onSaid(
        status === "approve"
          ? `Took ${nameOf(sentence)}'s sentence out of the gallery. It's waiting for you again.`
          : `${nameOf(sentence)}'s sentence isn't sent back any more. It's waiting for you again.`
      );
      // Its button is gone: the keyboard goes back to the list's button,
      // once the buttons are turned back on (see below)
      focusToggle.current = true;
      // (The undo answers with the newest of the whole list; with only his
      // shown, or older ones too, take the undone one out where it is, so
      // what's already shown stays)
      if (only || (Array.isArray(decisions) && decisions.length > PAGE)) {
        setDecisions((prev) => (Array.isArray(prev) ? prev.filter((s) => s._id !== sentence._id) : prev));
      } else {
        setDecisions(data.decisions);
        setMore(data.decisions.length >= PAGE);
      }
    } catch (error) {
      const response = (error as AxiosError<{ message?: string; paused?: boolean }>).response;
      const pausedLine =
        response?.data?.paused === true && typeof response.data.message === "string" && response.data.message;
      const stale = response?.status === 409 && !pausedLine;
      setFailed(pausedLine ? { line: `${pausedLine}.` } : stale ? "stale" : "failed");
      // The latest list, so the out-of-date entry doesn't stay to fail again
      if (stale) {
        try {
          const { data } = await fetchList();
          if (Array.isArray(data)) {
            setDecisions(data);
            setMore(data.length >= PAGE);
          }
        } catch {
          // keep the list shown
        }
      }
    }
    onSaving(null);
  }

  return (
    <section className="paper-review__recent">
      <h2 className="paper-review__recent-title">
        <button
          type="button"
          ref={toggle}
          className="paper-btn paper-review__cancel paper-review__recent-toggle"
          aria-expanded={open}
          disabled={saving !== null}
          onClick={() => {
            // Opening it shows "Loading" until the latest list arrives
            if (!open) setDecisions(null);
            if (open) {
              setOnly(false);
              setMore(false);
            }
            asked.current += 1;
            setOpen(!open);
            setFailed(false);
            setOlderFailed(false);
          }}
        >
          Recent decisions
        </button>
      </h2>
      {open && (
        <>
          <div className="paper-review__filters" role="group" aria-label="Show">
            <button type="button" className="paper-review__filter" aria-pressed={!only} disabled={busy} onClick={() => pick(false)}>
              All decisions
            </button>
            <button type="button" className="paper-review__filter" aria-pressed={only} disabled={busy} onClick={() => pick(true)}>
              Only Scribbles&apos; decisions
            </button>
          </div>
          {failed && (
            <p className="paper-review__failed" role="alert">
              {typeof failed === "object"
                ? failed.line
                : failed === "stale"
                  ? "This sentence changed or its decision was already taken back. Here's the latest."
                  : "That didn't save. If the sentence is still here, press the button again."}
            </p>
          )}
          {decisions === null ? (
            <p>Loading the recent decisions…</p>
          ) : decisions === "failed" ? (
            <p role="alert">
              We couldn&apos;t load the recent decisions. Check your internet connection, then open
              them again.
            </p>
          ) : decisions.length === 0 ? (
            <p>{only ? "Scribbles hasn't decided any yet." : "No decisions yet."}</p>
          ) : (
            <ol ref={list} className="paper-review__decisions" aria-label={only ? "Scribbles' decisions" : "Recent decisions"}>
              {decisions.map((sentence) => {
                const name = nameOf(sentence);
                const label = sentence.approved ? "Take out of gallery" : "Undo send back";
                const byScribbles = sentence.decidedBy === "scribbles";
                return (
                  <li className="paper-review__card" key={sentence._id}>
                    <div className="paper-review__who">
                      <h3>{name}</h3>
                      <span className="paper-review__waited">
                        {sentence.approved ? "In the gallery" : "Sent back"}
                      </span>
                      {byScribbles && (
                        <span className="paper-review__by-scribbles" id={`by-scribbles-${sentence._id}`}>
                          Scribbles decided
                        </span>
                      )}
                    </div>
                    <p className="paper-review__show">{sentence.show}</p>
                    <div className="paper-review__decide">
                      <button
                        type="button"
                        data-decision={sentence._id}
                        className="paper-btn paper-review__cancel"
                        aria-label={
                          saving === sentence._id ? `Saving: ${name}'s sentence` : `${label}: ${name}'s sentence`
                        }
                        aria-describedby={byScribbles ? `by-scribbles-${sentence._id}` : undefined}
                        disabled={busy}
                        onClick={() => undo(sentence)}
                      >
                        {saving === sentence._id ? "Saving…" : label}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          {more && Array.isArray(decisions) && decisions.length > 0 && (
            <>
              <p className="paper-review__waited">Showing {only ? "Scribbles' newest" : "the newest"} ones first. Press Show older for more.</p>
              {olderFailed && (
                <p className="paper-review__failed" role="alert">
                  We couldn&apos;t load the older ones. Press Show older to try again.
                </p>
              )}
              <button
                type="button"
                className="paper-btn paper-review__cancel"
                aria-disabled={loadingOlder || undefined}
                disabled={saving !== null}
                onClick={showOlder}
              >
                Show older
              </button>
              <p className="paper-review__waited" role="status">
                {loadingOlder ? "Loading older ones…" : ""}
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}

export default RecentDecisions;
