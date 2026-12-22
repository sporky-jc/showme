// The hook the Write page calls with the sentence: it works out which of
// Scribbles' moves to play (moves.ts has the rules), and hands them to his
// live view. The moves are silent: the coach's bubble still says everything.
//   - A small nod for each finished word (he looks down at the box while
//     the child types).
//   - A playful move once a sentence ends and the typing pauses for 2 s, if
//     the whole text isn't calm. At most one move every 3 s; one that comes
//     too soon is dropped, never saved for later.
//   - A light bulb after a longer pause, on a short finished sentence.
//   - A scribble when "Need an idea?" opens, on a finished sentence.
// A sentence that loads (editing, a kept draft) plays nothing: only the
// child's own typing does.
import { useEffect, useRef, useState } from "react";
import {
  DANCE_AT,
  calm,
  endsSentence,
  finishedWords,
  forget,
  mayMove,
  pickMove,
  playedFor,
  wordCount,
  type Move,
  type Played,
} from "./moves";

// What his live view plays (Scribbles' `moves`)
export interface ScribblesMoves {
  // "name:count": each new value plays that move once
  act: string;
  // "typing" while the child types
  state: string;
  // Goes up by one for each finished word: he nods
  key: number;
}

// How long after the last key he waits for a sentence's move, and for the
// light bulb
export const PAUSE = 2000;
export const BULB_PAUSE = 8000;

export function useScribblesCoach({
  text,
  tellWord,
  typed,
  ideasOpen,
}: {
  text: string;
  // The Tell's telling word, if the sentence repeats it
  tellWord: string | null;
  // Whether the child has typed (a loaded sentence plays nothing)
  typed: boolean;
  // Whether "Need an idea?" is open
  ideasOpen: boolean;
}): ScribblesMoves {
  const [act, setAct] = useState("");
  // The text he last saw, how many of its words were finished, the nod
  // count, and whether the child is typing. Worked out as the text changes
  // (React's "adjust state when a prop changes"), not in an effect.
  const [seen, setSeen] = useState({ text, finished: finishedWords(text), key: 0, typing: false });
  if (text !== seen.text) {
    const finished = finishedWords(text);
    setSeen({
      text,
      finished,
      key: typed && finished > seen.finished ? seen.key + 1 : seen.key,
      typing: typed,
    });
  }
  const played = useRef<Played | null>(null);
  const last = useRef<{ at: number; move: Move } | null>(null);
  const count = useRef(0);
  // The text the last change left, to tell typing on at the end from an
  // edit earlier in it or a delete
  const before = useRef(text);

  const tryMove = (move: Move) => {
    const at = Date.now();
    if (!mayMove(last.current, at)) return;
    last.current = { at, move };
    count.current += 1;
    setAct(`${move}:${count.current}`);
  };

  useEffect(() => {
    if (!typed || !played.current) {
      // Where counting starts: the loaded sentence counts as played
      played.current = playedFor(text, tellWord);
      if (!typed) {
        before.current = text;
        return;
      }
    }
    played.current = forget(played.current, text, tellWord);
    // Only typing on at the end can finish a sentence: an edit earlier in
    // the text, or a delete, plays nothing (the end mark there was already
    // there, and the rest may not be typed yet)
    const typedOn = text.length > before.current.length && text.startsWith(before.current);
    before.current = text;
    if (!typedOn) {
      const rest = window.setTimeout(() => setSeen((now) => ({ ...now, typing: false })), PAUSE);
      return () => window.clearTimeout(rest);
    }
    const settle = window.setTimeout(() => {
      setSeen((now) => ({ ...now, typing: false }));
      const picked = pickMove(text, tellWord, played.current!);
      if (!picked) return;
      // Used up even if it comes too soon
      played.current = picked.played;
      tryMove(picked.move);
    }, PAUSE);
    const bulb = window.setTimeout(() => {
      if (endsSentence(text) && wordCount(text) < DANCE_AT && !calm(text)) tryMove("idea");
    }, BULB_PAUSE);
    return () => {
      window.clearTimeout(settle);
      window.clearTimeout(bulb);
    };
    // (tellWord follows the text; tryMove only uses refs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, typed]);

  // "Need an idea?" just opened: he scribbles, on a finished sentence
  const wasOpen = useRef(ideasOpen);
  useEffect(() => {
    const opened = ideasOpen && !wasOpen.current;
    wasOpen.current = ideasOpen;
    if (opened && typed && endsSentence(text) && !calm(text)) tryMove("scribble");
    // (only when it opens, not as the text changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideasOpen]);

  const { key, typing } = seen;
  return { act, state: typing ? "typing" : "", key };
}
