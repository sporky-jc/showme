// The limit on "Try again"s for one sentence. Kept apart from reviewer.ts,
// with nothing but types imported, so the Teacher page's route can apply it
// too without loading the reviewer (its dictionary and providers).
import type { Suggestion } from "./contract.js";
import type { TipId } from "./tips.js";

// How many times one sentence may be sent back with "Try again". A child
// fixes one thing per try; after two, another "Try again" is more likely to
// make them give up than to help, so Scribbles leaves the sentence to a
// person. Applied where the suggestion is made (reviewer.ts), so it holds the
// same once Scribbles sends sentences back on its own, and again where the
// Teacher page shows it (controllers/routes.ts), for a suggestion saved
// before the latest send-back.
export const MAX_SEND_BACKS = 2;

// When Scribbles decides (reviewer/apply.ts), a miss about the writing goes
// back past that limit too, with bigger help for the child and a "Have a
// look" card for the teacher (the owner's choice, Jan 1: only a real worry
// waits for a teacher, tasks/third-miss-plan.md). Only these tips: any
// other, and any new one, waits for a teacher. Left out on purpose: kind
// words, private details and not in English (safety), and spelling, since a
// right word our dictionary lacks ("pancit") would come back every time.
const PAST_THE_LIMIT: ReadonlySet<TipId> = new Set<TipId>([
  "see", "hear", "feel", "smell", "taste", "senses", "action", "compare", "more",
  "metaphor", "personification", "hyperbole", "allusion", "soundWord", "alliteration",
  "simileFits", "soundFits", "personFits",
  "showNotTell", "ownWords", "readAloud", "capitals", "endMark", "punctuation", "onTopic",
]);
// "onTopic" with no check is the rules' own step for a trick (decide.ts,
// h202): the safety model may have worried about it, with no note saying so
// "checkWriting" is two clean-up slips at once: a teacher's only when one is
// a misspelled word, and when nobody says whether one is
export const mayGoBackAgain = ({ tip, check, teacher }: { tip?: string | null; check?: string | null; teacher?: string | null }, misspelled = true) =>
  !teacher && (PAST_THE_LIMIT.has(tip as TipId) || (tip === "checkWriting" && !misspelled)) && (tip !== "onTopic" || Boolean(check));

// A "redo" for a sentence already sent back MAX_SEND_BACKS times becomes
// "unsure", for a person, whoever suggested it (the rules, the AI or the
// writing checks). Its tip goes (a person picks one, if any), and the
// mistakes found stay as evidence for the teacher. A note for the teacher on
// the send-back (the line's `teacher`) goes too: it's no longer a send-back
// to tell them about, but the teacher's own call. An approval is still an
// approval, and a hold is already "unsure", with its own reasons. Applying
// it twice changes nothing more. (A broken record may hold no reasons, or one
// that isn't in a list: it must not stop the whole page.)
export const withinSendBacks = <S extends Pick<Suggestion, "verdict" | "tip" | "reasons"> & { teacher?: unknown }>(
  suggestion: S,
  sentBack: number
): S => {
  if (suggestion.verdict !== "redo" || sentBack < MAX_SEND_BACKS) return suggestion;
  const { teacher: _note, ...rest } = suggestion;
  return { ...rest, verdict: "unsure", tip: null, reasons: [...[suggestion.reasons ?? []].flat(), "redo-limit"] } as S;
};
