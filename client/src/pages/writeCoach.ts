import { mayTellOfHarm, type ScribblesMood, type ScribblesProp } from "../scribbles";

// A sentence this long has room for a detail
export const WORD_GOAL = 8;

// Whether Scribbles and the line under the box stay calm: from the moment the
// text may tell of harm, until the student has added to the end, their last
// word is finished and nothing may tell of harm. So a harm word being fixed
// ("hurt", "hur") never brings the praise back. Half-typed words set the check
// off in harmless sentences too ("th"), so it can't last for good.
export function staysCalm(was: { text: string; calm: boolean }, text: string): boolean {
  if (text.trim() === "") return false;
  if (mayTellOfHarm(text)) return true;
  const finishedAWord = text.length > was.text.length && text.startsWith(was.text) && !/[\p{L}\p{N}'’]$/u.test(text);
  return was.calm && !finishedAWord;
}

// The line under the box, after the word count
export function cheerFor(words: number, calm: boolean, tellWord: string | null = null): string {
  if (words === 0) return "Don't just tell me. Show me!";
  if (words < WORD_GOAL) return calm ? "You can add more." : "Keep going, add a detail!";
  if (calm) return "You can send it any time.";
  // (no praise while Scribbles asks for the Tell word to go)
  return tellWord ? "Almost! Show, don't tell." : "Nice and vivid!";
}

// What Scribbles says on the Write page, and how he looks while he says it,
// worked out in one place so the two can't disagree. His words change when
// the sentence reaches a new stage, not with every letter, so a screen
// reader isn't talked over.
export function coachFor({
  tip,
  redoUntouched,
  tellWord,
  words,
  usedSenses,
  senseCoach,
  calm,
  unsent = false,
}: {
  // The sense tip the student just asked for, if it is still showing
  tip: string | null;
  // A sentence sent back for another try, before any change
  redoUntouched: boolean;
  // The Tell's telling word, if the sentence repeats it
  tellWord: string | null;
  words: number;
  // How many senses the sentence uses (0 without the sense coach)
  usedSenses: number;
  // The senseCoach feature (see features.ts)
  senseCoach: boolean;
  // The sentence may tell of harm (see staysCalm): then he keeps his
  // everyday face, doesn't praise or push, and says how to send it
  calm: boolean;
  // These very words couldn't be sent: no cheering beside the red note
  unsent?: boolean;
}): { text: string; mood: ScribblesMood; prop: ScribblesProp } {
  const clear = words >= WORD_GOAL && (!senseCoach || usedSenses >= 2) && !tellWord && !calm;
  const cheers = clear && !unsent;
  const mood: ScribblesMood = tellWord ? "worried" : cheers ? "happy" : tip !== null ? "thinking" : "idle";
  const prop: ScribblesProp = cheers ? "none" : "note";
  return { text: textFor(), mood, prop };

  function textFor() {
    if (tip !== null) return tip;
    if (redoUntouched) {
      return senseCoach
        ? "Let's make it even better. Tap “Need an idea?” for a tip!"
        : "Let's make it even better!";
    }
    if (tellWord) return `“${tellWord}” is the Tell word. Can you show it instead?`;
    if (words === 0) {
      return senseCoach
        ? "Stuck? Tap “Need an idea?” and I'll help you think!"
        : "Write your sentence. I'll try to picture it!";
    }
    if (calm) return calmText();
    if (words < WORD_GOAL) return "It's getting clearer! Add a detail.";
    if (!senseCoach) return "I can picture it!";
    if (usedSenses === 0) return "I see shapes, but no details yet. What would you see or hear?";
    if (usedSenses === 1) return "Ooh, getting there! Can you add a second sense?";
    return `I can picture it! You used ${usedSenses} senses.`;
  }

  // For an ordinary sentence too, as the check says yes too often on
  // purpose: nothing here may hint that a sentence was picked out
  function calmText() {
    if (words < WORD_GOAL) return "You can add more, or press Ask Scribbles.";
    const thanks = "Thank you for writing this.";
    if (!senseCoach || usedSenses >= 2) return `${thanks} Press Ask Scribbles when you're ready.`;
    return usedSenses === 0
      ? `${thanks} You can add what you see or hear, or press Ask Scribbles.`
      : `${thanks} You can add another sense, or press Ask Scribbles.`;
  }
}
