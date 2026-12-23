import { useEffect, useRef, useState } from "react";
import * as api from "../api";
import type { PauseAnswer, PausedFamily } from "../api/types";
import { checkInLine, hiddenLine, listed } from "./pauseWords";

// Under the Teacher page's queue, for the teacher who may pause families
// (the site's owner): the families paused now, each with the way to unpause
// it. Closed until the teacher opens it; the button says how many, and a
// line beside it says when a hidden sentence is a "Check in". Nothing shows
// when no family is paused.
function PausedFamilies({
  families,
  onAnswer,
  onEmpty,
  saving,
  onSaving,
}: {
  families: PausedFamily[];
  // The queue and the paused list as the server has them after an unpause,
  // and what to tell screen readers
  onAnswer: (answer: PauseAnswer, said: string) => void;
  // The last family was unpaused, so this is gone: the keyboard needs a place
  onEmpty: () => void;
  // The change being saved anywhere on the page: every button waits for it
  saving: string | null;
  onSaving: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // Set when an unpause has been saved, and used (once) after the redraw
  // that turns the buttons back on: the row that took its place, or the
  // list's button
  const focusRow = useRef<number | null>(null);
  useEffect(() => {
    if (saving !== null || focusRow.current === null) return;
    const place = focusRow.current;
    focusRow.current = null;
    const rows = list.current?.querySelectorAll("button") ?? [];
    const next = rows[Math.min(place, rows.length - 1)] ?? toggle.current;
    if (next) next.focus();
    else onEmpty();
  });

  async function unpause(family: PausedFamily, place: number) {
    if (saving) return;
    onSaving(`family ${family._id}`);
    setFailed(false);
    try {
      const { data } = await api.unpauseFamily(family._id);
      const back =
        family.hidden === 0 ? "" : family.hidden === 1 ? " 1 sentence is back." : ` ${family.hidden} sentences are back.`;
      onAnswer(data, `Unpaused ${family.tag}.${back}`);
      focusRow.current = place;
    } catch {
      setFailed(true);
      // Back to the pressed button, once it is turned on again
      focusRow.current = place;
    }
    onSaving(null);
  }

  if (families.length === 0) return null;
  const checkIn = families.reduce((sum, family) => sum + family.checkIn, 0);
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
            setOpen(!open);
            setFailed(false);
          }}
        >
          Paused families ({families.length})
        </button>
      </h2>
      {open ? (
        <>
          <p>Their kids can&apos;t sign in or write. Their sentences wait here, out of sight.</p>
          {failed && (
            <p className="paper-review__failed" role="alert">
              That didn&apos;t save. Press the button again.
            </p>
          )}
          <ul className="paper-review__paused" aria-label="Paused families" ref={list}>
            {families.map((family, place) => {
              const kids = listed(family.kids);
              const busy = saving === `family ${family._id}`;
              return (
                <li key={family._id}>
                  <div>
                    <p className="paper-review__name">
                      <span className="paper-review__family">{family.tag}</span>
                      <strong translate="no">{kids}</strong>
                    </p>
                    <p>
                      {hiddenLine(family.hidden)}
                      {family.checkIn > 0 && (
                        <strong className="paper-review__check-in"> {checkInLine(family.checkIn, family.hidden)}</strong>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="paper-btn paper-review__cancel"
                    aria-label={busy ? `Saving: ${family.tag}` : `Unpause ${family.tag}: ${kids}`}
                    disabled={saving !== null}
                    onClick={() => unpause(family, place)}
                  >
                    {busy ? "Saving…" : `Unpause ${family.tag}`}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        checkIn > 0 && (
          <p className="paper-review__check-in">
            {checkIn === 1
              ? "1 hidden sentence is a “Check in”."
              : `${checkIn} hidden sentences are “Check in”.`}
          </p>
        )
      )}
    </section>
  );
}

export default PausedFamilies;
