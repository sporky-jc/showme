import type { Technique, TellSentence, TellSet } from "./api/types";

// Finding a Tell, and saying what it asks for (see tasks/plan.md).
//
// A student's sentence names its Tell by id: its title ("day7"). Tells are
// found by that id, never by their place in the list, so new Tells and paths
// can't move an old sentence's Tell or photo.

// The Tell with this id, if the list has it
export const tellById = (tells: readonly TellSentence[], id: string | undefined) =>
  id === undefined ? undefined : tells.find((tell) => tell.id === id);

// Whether a Tell list can be looked up by id. A browser may still hold a list
// saved before Tells had ids: that one has to be fetched again.
export const hasIds = (tells: readonly Partial<TellSentence>[]) =>
  tells.length > 0 && tells.every((tell) => typeof tell.id === "string");

// Classic's later Tells name their ask in their words: "(Use a Simile)". The
// stored words keep it (the reviewer reads it), but on screen the badge says
// it instead, so it's taken off here.
const ASK = /\s*\(\s*use\s+(?:an?\s+)?[a-z]+\s*\)\s*$/i;
export const withoutAsk = (tell: string) => tell.replace(ASK, "");

// The next Tell to write: the first one on the list the student hasn't
// written for, or undefined once they've written them all (all done). The
// list's order is the road, so a Tell they missed comes up again.
//
// A student who starts at a later set gets the first one from there on. Once
// those are written, they get the earlier ones they jumped over.
//
// A sentence is for the Tell its title names. Some old sentences have another
// title: those count for the Tell whose words they were stored with.
export const nextTell = (
  sentences: readonly { title: string; tell: string }[],
  tells: readonly TellSentence[],
  startSet?: TellSet | null
): TellSentence | undefined => {
  const ids = new Set(tells.map(({ id }) => id));
  const written = new Set(sentences.map(({ title }) => title));
  const oldWords = new Set(
    sentences.filter(({ title }) => !ids.has(title)).map(({ tell }) => withoutAsk(tell).trim())
  );
  // (A list saved before there were sets has no levels: start at its beginning)
  const start = startSet ? Math.max(0, tells.findIndex((tell) => tell.level === startSet)) : 0;
  return [...tells.slice(start), ...tells.slice(0, start)].find(
    ({ id, tell }) => !written.has(id) && !oldWords.has(withoutAsk(tell))
  );
};

// What the badge says a Tell asks for. Every Tell asks for the senses, so
// those get no badge.
const ASKS: Record<Exclude<Technique, "senses">, string> = {
  simile: "a simile",
  metaphor: "a metaphor",
  personification: "personification",
  onomatopoeia: "a sound word",
  hyperbole: "hyperbole",
  alliteration: "alliteration",
  allusion: "an allusion",
};

export const askOf = (technique: Technique | undefined) =>
  technique && technique !== "senses" ? `This Tell asks for ${ASKS[technique]}` : null;

// Today's hint for writing the Tell: the senses, or what the Tell asks for
export const hintFor = (technique: Technique | undefined) =>
  technique && technique !== "senses"
    ? `Show it with ${ASKS[technique]}.`
    : "Show it with what you see, hear and feel.";
