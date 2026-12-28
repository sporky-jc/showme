import type { TellSet } from "../api/types";
import { SETS } from "../sets";

// What a pick did. `now`: the set the kid is in, by the server's answer. Not
// the picked one when they have written every Tell in it already.
export const setChanged = (name: string, picked: TellSet, now: TellSet | null | undefined) =>
  now && now !== picked
    ? `${name} has written every ${SETS[picked].name} sentence, so their next one is from ${SETS[now].name}.`
    : `${name} starts at ${SETS[picked].name} now.`;
