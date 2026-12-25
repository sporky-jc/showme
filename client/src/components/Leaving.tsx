import { useEffect, useId, useRef, useState } from "react";
import { dayOf, LONGEST_WAIT_DAYS, type Leaving } from "./useLeaving";

// What a student who signs in with Google sees of "Delete my account"
// (components/useLeaving.ts has the presses): the note, and the button.

const Failed = ({ why }: { why: string }) =>
  why ? (
    <p className="paper-review__failed" role="alert">
      {why}
    </p>
  ) : null;

// The note with the date, and the line that says out loud what a press did
// (always there for these students: a line that comes with its words may not
// be read out)
export const LeavingNote = ({ leaving }: { leaving: Leaving }) => {
  const { canDelete, deleteAt, busy, failed, said, note, keep } = leaving;
  const [now] = useState(Date.now);
  if (!canDelete && !deleteAt) return null;
  const date = deleteAt ? new Date(deleteAt) : undefined;
  const last = date && new Date(date);
  last?.setDate(last.getDate() + LONGEST_WAIT_DAYS);
  return (
    <>
      <p className="visually-hidden" role="status">
        {said}
      </p>
      {date && last && (
        <div ref={note} className="paper-leaving__bar">
          <p>
            {date.getTime() > now
              ? `Your account will be deleted on ${dayOf(date)}. You can still write until then.`
              : `Your account will be deleted once we finish checking your sentences, by ${dayOf(last)} at the latest.`}
          </p>
          <button type="button" className="paper-btn" aria-disabled={busy || undefined} onClick={keep}>
            Keep my account
          </button>
          <Failed why={failed} />
        </div>
      )}
    </>
  );
};

// "Delete my account", at the end of My sentences. It asks first, and
// keeping is the bright button.
// (Its own part, so an answered question is gone, not open again after "Keep")
export const LeavingFoot = ({ leaving }: { leaving: Leaving }) =>
  leaving.canDelete && !leaving.deleteAt ? <Question leaving={leaving} /> : null;

const Question = ({ leaving }: { leaving: Leaving }) => {
  const { busy, failed, foot, remove, forget } = leaving;
  const [asking, setAsking] = useState(false);
  const askButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  const warning = useId();
  useEffect(() => {
    if (asking) keepButton.current?.focus();
    else if (wasAsking.current) askButton.current?.focus();
    wasAsking.current = asking;
  }, [asking]);
  return (
    <section ref={foot} className="paper-leaving" aria-labelledby="leaving-show-me">
      <h2 id="leaving-show-me">Leaving Show ME</h2>
      {asking ? (
        <div className="paper-leaving__ask" role="group" aria-label="Delete my account?" aria-describedby={warning}>
          <div id={warning}>
            <p>
              <strong>
                Delete your account? In 7 days, your account and your sentences are deleted for good. You can change
                your mind until then.
              </strong>
            </p>
            <p>
              Is a sentence still waiting to be checked? Then we wait for it, up to 30 more days. If it still
              isn&apos;t checked, we keep that sentence, but without your name.
            </p>
          </div>
          <button
            ref={keepButton}
            type="button"
            className="paper-btn paper-btn--action"
            aria-disabled={busy || undefined}
            onClick={() => {
              if (busy) return;
              forget();
              setAsking(false);
            }}
          >
            Keep my account
          </button>
          <button type="button" className="paper-btn" aria-disabled={busy || undefined} onClick={remove}>
            {busy ? "Saving…" : "Yes, delete it"}
          </button>
          <Failed why={failed} />
        </div>
      ) : (
        <>
          <p>This deletes your sentences and your account.</p>
          <button ref={askButton} type="button" className="paper-btn" onClick={() => setAsking(true)}>
            Delete my account
          </button>
        </>
      )}
    </section>
  );
};
