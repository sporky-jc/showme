import React, { useEffect, useId, useRef, useState } from "react";
import type { TellSet } from "../api/types";
import { GROWN_UP, SETS, SET_ORDER } from "../sets";
import { setChanged } from "./kidSetWords";

// A kid's set of Tells on their card (pages/MyKids.tsx), and changing it. The
// kid can change it too ("Change my set"): the newest choice wins.
// `onPick` answers the set they are in now, or false if it wasn't saved.
function KidSet({
  name,
  set,
  busy,
  onPick,
}: {
  name: string;
  set: TellSet | null;
  busy: boolean;
  onPick: (set: TellSet) => Promise<TellSet | null | false>;
}) {
  const [open, setOpen] = useState(false);
  // What the last pick here did, explained while it is still so: the kid may
  // change their set too
  const [last, setLast] = useState<{ picked: TellSet; now: TellSet | null } | null>(null);
  const change = useRef<HTMLButtonElement>(null);
  const ask = useRef<HTMLParagraphElement>(null);
  const wasOpen = useRef(false);
  const askId = useId();
  // Each press takes its own button away: the keyboard goes to the question,
  // and back to "Change set" once it is answered
  useEffect(() => {
    if (open) ask.current?.focus();
    else if (wasOpen.current) change.current?.focus();
    wasOpen.current = open;
  }, [open]);

  return (
    <div className="paper-kids__set">
      <p>
        Set: <strong>{set ? SETS[set].name : "Not picked yet"}</strong>
        {set && ` (${GROWN_UP[set]})`}
      </p>
      {!open && last && last.now === set && set !== last.picked && <p>{setChanged(name, last.picked, set)}</p>}
      {!open ? (
        <button ref={change} type="button" className="paper-btn" aria-label={`Change set for ${name}`} onClick={() => setOpen(true)}>
          Change set
        </button>
      ) : (
        <div className="paper-kids__ask" role="group" aria-labelledby={askId}>
          <p ref={ask} id={askId} tabIndex={-1}>
            Which set fits {name}? They can change it too. Nothing they wrote is lost.
          </p>
          {SET_ORDER.map((choice) => (
            <button
              key={choice}
              type="button"
              className="paper-btn"
              aria-disabled={busy || undefined}
              onClick={async () => {
                if (busy) return;
                const now = await onPick(choice);
                if (now === false) return;
                setLast({ picked: choice, now });
                setOpen(false);
              }}
            >
              {SETS[choice].name} ({GROWN_UP[choice]})
            </button>
          ))}
          <button type="button" className="paper-btn" aria-disabled={busy || undefined} onClick={() => !busy && setOpen(false)}>
            Don&apos;t change it
          </button>
        </div>
      )}
    </div>
  );
}

export default KidSet;
