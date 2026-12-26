// The hook the Write page calls with the sentence: it works out which of
// Scribbles' moves to play (moves.ts has the rules), and hands them to his
// live view. The moves are silent: the coach's bubble still says everything.
//   - He looks down at the box when the child starts typing, with a nod if
//     that first key finishes a word, then holds still until a 2 s pause:
//     every change wakes his 5 s settle, so a nod per word would keep him
//     moving the whole time a child types (WCAG 2.2.2).
//   - A playful move once a sentence ends and the typing pauses for 2 s, if
//     the whole text isn't calm. At most one move every 3 s; one that comes
//     too soon is dropped, never saved for later.
//   - A light bulb after a longer pause, on a short finished sentence.
//   - A scribble when "Need an idea?" opens, on a finished sentence.
//   - A phone's keyboard covers him while a child types: a move picked then
//     waits, and plays once he can be seen, if the words are still the same.
// A sentence that loads (editing, a kept draft) plays nothing: only the
// child's own typing does.
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  DANCE_AT,
  calm,
  endsSentence,
  finishedWords,
  forget,
  lastSentenceStart,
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
// The light bulb waits until this long after the last move began
const REST = 5000;

// Whether a keyboard (or anything that makes the window's view smaller)
// covers at least half of him. A browser that can't say counts as no.
const covered = (place: HTMLElement | null | undefined) => {
  const view = window.visualViewport;
  if (!view || !place || view.scale > 1) return false;
  const { top, height } = place.getBoundingClientRect();
  return height > 0 && top + height / 2 > view.offsetTop + view.height;
};

export function useScribblesCoach({
  text,
  tellWord,
  typed,
  ideasOpen,
  place,
  sending = false,
}: {
  text: string;
  // The Tell's telling word, if the sentence repeats it
  tellWord: string | null;
  // Whether the child has typed (a loaded sentence plays nothing)
  typed: boolean;
  // Whether "Need an idea?" is open
  ideasOpen: boolean;
  // Where he stands on the page
  place?: RefObject<HTMLElement | null>;
  // Whether the sentence is on its way
  sending?: boolean;
}): ScribblesMoves {
  const [act, setAct] = useState("");
  // The text he last saw, how many of its words were finished, the nod
  // count, and whether the child is typing. Worked out as the text changes
  // (React's "adjust state when a prop changes"), not in an effect.
  const [kept, setSeen] = useState({ text, finished: finishedWords(text), key: 0, typing: false });
  // This pass already uses the new values: a first key counts as typing at
  // once, so his face can't change on it
  let seen = kept;
  if (text !== kept.text) {
    const finished = finishedWords(text);
    seen = {
      text,
      finished,
      // A nod only on the first change after a pause: while the child keeps
      // typing he holds still, so no motion runs past 5 s (WCAG 2.2.2)
      key: typed && finished > kept.finished && !kept.typing ? kept.key + 1 : kept.key,
      typing: typed,
    };
    setSeen(seen);
  }
  const played = useRef<Played | null>(null);
  const last = useRef<{ at: number; move: Move } | null>(null);
  const count = useRef(0);
  // The text the last change left, to tell typing on at the end from an
  // edit earlier in it or a delete
  const before = useRef(text);
  // Where the child's own unbroken typing starts: the end of a loaded text,
  // or of the text at its last edit or delete. Only a sentence that starts
  // there or after it can play.
  const fresh = useRef(text.trimEnd().length);
  const ownSentence = (text: string) => lastSentenceStart(text) >= fresh.current;

  // The move that waits for the keyboard to go
  const held = useRef<Move | null>(null);
  // The words last sent: no more moves for them, so he never plays beside
  // "We couldn't send"
  const sent = useRef<string | null>(null);

  const tryMove = (move: Move) => {
    if (sent.current === text) return;
    if (covered(place?.current)) {
      // (the first one: it's for a word they used, and the light bulb that
      // comes later isn't)
      held.current ??= move;
      return;
    }
    held.current = null;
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
        fresh.current = text.trimEnd().length;
        return;
      }
    }
    played.current = forget(played.current, text, tellWord);
    // Only typing on at the end can finish a sentence: an edit earlier in
    // the text, or a delete, plays nothing (the end mark there was already
    // there, and the rest may not be typed yet)
    const typedOn = text.length > before.current.length && text.startsWith(before.current);
    before.current = text;
    if (!typedOn) fresh.current = text.trimEnd().length;
    if (!typedOn || !ownSentence(text)) {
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
      // Not right behind a move that waited: he rests first (WCAG 2.2.2)
      if (last.current && Date.now() - last.current.at < REST) return;
      if (endsSentence(text) && ownSentence(text) && wordCount(text) < DANCE_AT && !calm(text)) tryMove("idea");
    }, BULB_PAUSE);
    return () => {
      window.clearTimeout(settle);
      window.clearTimeout(bulb);
    };
    // (tellWord follows the text; tryMove only uses refs)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, typed]);

  // The keyboard went, or the page scrolled: he plays the move that waited.
  // New words drop it, so it never plays on a sentence it wasn't picked for,
  // and so does sending.
  useEffect(() => {
    held.current = null;
    if (sending) sent.current = text;
    const look = () => {
      if (held.current && !covered(place?.current)) tryMove(held.current);
    };
    const view = window.visualViewport;
    view?.addEventListener("resize", look);
    view?.addEventListener("scroll", look);
    window.addEventListener("scroll", look, { passive: true });
    return () => {
      view?.removeEventListener("resize", look);
      view?.removeEventListener("scroll", look);
      window.removeEventListener("scroll", look);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, sending]);

  // "Need an idea?" just opened: he scribbles, on a finished sentence
  const wasOpen = useRef(ideasOpen);
  useEffect(() => {
    const opened = ideasOpen && !wasOpen.current;
    wasOpen.current = ideasOpen;
    if (opened && typed && endsSentence(text) && ownSentence(text) && !calm(text)) tryMove("scribble");
    // (only when it opens, not as the text changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideasOpen]);

  const { key, typing } = seen;
  return { act, state: typing ? "typing" : "", key };
}
